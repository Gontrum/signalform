/**
 * Journey: the recently added albums on home
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  albumDetailResponse,
  listenBrainzConfig,
  playingStatusResponse,
  populatedSearchResponse,
  recentlyAddedAlbumsResponse,
} from '../helpers/fixtures.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const { albums } = recentlyAddedAlbumsResponse
const LAST = albums.length - 1

const fiveSuggestions = {
  suggestions: ['Nova Vale', 'Kite Harbor', 'Mira North', 'Static Bloom', 'Nova Echo'].map(
    (artist, index) => ({ id: `artist-${String(index)}`, type: 'artist' as const, artist }),
  ),
  query: 'nova',
}

type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const boxOf = async (locator: Locator): Promise<Box> => {
  const box = await locator.boundingBox()
  if (box === null) {
    throw new Error('element has no box')
  }
  return box
}

const rowOf = (page: Page): Locator => page.getByTestId('recently-added-list')
const tilesOf = (page: Page): Locator => page.getByTestId('recently-added-album')
const paneOf = (page: Page): Locator => page.getByTestId('search-home')

const mockHome = async (page: Page): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    playbackStatus: playingStatusResponse,
    libraryAlbums: recentlyAddedAlbumsResponse,
    albumDetail: albumDetailResponse,
    autocomplete: fiveSuggestions,
    search: populatedSearchResponse,
  })
}

const onLibraryAlbums = (url: URL): boolean => url.pathname === '/api/library/albums'

const openHome = async (page: Page): Promise<void> => {
  await mockHome(page)
  await page.goto('/')
  await expect(page.getByTestId('loved-radio-button')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Kürzlich hinzugefügt' })).toBeVisible()
}

const scrollRowTo = async (page: Page, left: number): Promise<void> => {
  await rowOf(page).evaluate((row, to) => row.scrollTo({ left: to }), left)
  expect(await rowOf(page).evaluate((row) => row.scrollLeft)).toBe(left)
}

const positionsOf = async (
  page: Page,
): Promise<{ readonly top: number; readonly left: number }> => ({
  top: await paneOf(page).evaluate((pane) => pane.scrollTop),
  left: await rowOf(page).evaluate((row) => row.scrollLeft),
})

const openVisibleAlbumAndReturn = async (page: Page, index: number): Promise<void> => {
  // dispatchEvent: a real click would scroll the tile into view first.
  await tilesOf(page).nth(index).dispatchEvent('click')
  await expect(page).toHaveURL(new RegExp(`/album/${albums[index]!.id}$`))
  await expect(page.getByTestId('album-detail-view')).toBeVisible()
  await expect(paneOf(page)).toHaveCount(0)

  await page.getByTestId('page-header-back').click()
  await expect(page.getByTestId('album-detail-view')).toHaveCount(0)
  await expect(page.getByTestId('loved-radio-button')).toBeVisible()
}

for (const { width, height, visibleTiles, libraryTab, searchTab } of [
  {
    width: 375,
    height: 812,
    visibleTiles: 2.3,
    libraryTab: 'bottom-nav-library',
    searchTab: 'bottom-nav-search',
  },
  {
    width: 1280,
    height: 800,
    visibleTiles: 4.5,
    libraryTab: 'nav-library',
    searchTab: 'nav-search',
  },
] as const) {
  test.describe(`recently added on home at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } })

    test('the row sits between field and radio and cuts a tile at the edge, only the page scrolls vertically and nothing overflows', async ({
      page,
    }) => {
      await openHome(page)
      await expect(tilesOf(page)).toHaveCount(albums.length)
      await expect(tilesOf(page).first()).toHaveAccessibleName(
        `${albums[0]!.title} ${albums[0]!.artist}`,
      )

      const field = await boxOf(page.getByTestId('search-field'))
      const section = await boxOf(page.getByTestId('recently-added'))
      const radio = await boxOf(page.getByTestId('personal-radio-button'))
      expect(section.y, 'the row starts below the field').toBeGreaterThanOrEqual(
        field.y + field.height,
      )
      expect(section.y + section.height, 'the row ends above the radio').toBeLessThanOrEqual(
        radio.y,
      )

      const row = await boxOf(rowOf(page))
      const first = await boxOf(tilesOf(page).nth(0))
      const second = await boxOf(tilesOf(page).nth(1))
      const step = second.x - first.x
      const wholeTiles = Math.floor((row.x + row.width - first.x) / step)
      const cut = (row.x + row.width - first.x - wholeTiles * step) / first.width
      expect(Math.abs(wholeTiles + cut - visibleTiles), 'visible tiles').toBeLessThanOrEqual(0.15)

      for (const testId of ['recently-added-title', 'recently-added-artist']) {
        const text = page.getByTestId(testId).first()
        const { height: textHeight } = await boxOf(text)
        expect(textHeight, testId).toBeLessThanOrEqual(20)
        expect(await text.evaluate((el) => el.scrollWidth > el.clientWidth), testId).toBe(true)
      }

      expect(
        (await findVerticalScrollers(page)).filter((testId) => testId !== 'right-panel'),
        'only the page scrolls vertically',
      ).toEqual(['search-home'])
      await expectNoInnerHorizontalOverflow(page, 'home with the row')
    })

    test('nothing below moves when the albums arrive', async ({ page }) => {
      await mockHome(page)
      let release = (): void => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route(onLibraryAlbums, async (route) => {
        await released
        await route.fallback()
      })
      await page.goto('/')
      await expect(page.getByTestId('recently-added-placeholders')).toBeVisible()
      const radio = page.getByTestId('personal-radio-button')
      await expect(radio).toHaveAccessibleName('Persönliches Radio')
      const placeholder = await boxOf(page.getByTestId('recently-added-placeholder').nth(1))
      const before = await boxOf(radio)
      await expectNoInnerHorizontalOverflow(page, 'home while loading')

      release()
      await expect(tilesOf(page)).toHaveCount(albums.length)

      expect(await boxOf(radio)).toEqual(before)
      expect(await boxOf(tilesOf(page).nth(1))).toEqual(placeholder)
    })

    test('the last album can be reached', async ({ page }) => {
      await openHome(page)
      await rowOf(page).evaluate((row) => row.scrollTo({ left: row.scrollWidth }))

      await expect(tilesOf(page).nth(LAST)).toBeInViewport({ ratio: 0.99 })
      const row = await boxOf(rowOf(page))
      const last = await boxOf(tilesOf(page).nth(LAST))
      expect(last.x + last.width).toBeLessThanOrEqual(row.x + row.width + 0.5)
    })

    test('Tab brings a tile from beyond the edge into view', async ({ page }) => {
      await openHome(page)
      await page.getByTestId('search-input').focus()

      for (const index of [0, 1, 2, 3, 4, 5]) {
        await page.keyboard.press('Tab')
        await expect(tilesOf(page).nth(index)).toBeFocused()
        await expect(tilesOf(page).nth(index)).toBeInViewport({ ratio: 0.99 })
      }
    })

    test('an album leads back to the same place in the row', async ({ page }) => {
      await openHome(page)
      await scrollRowTo(page, 700)
      const before = await positionsOf(page)

      await openVisibleAlbumAndReturn(page, 6)

      expect(await positionsOf(page)).toEqual(before)
    })

    test('another tab ends the round trip', async ({ page }) => {
      await openHome(page)
      await scrollRowTo(page, 700)

      await page.getByTestId(libraryTab).click()
      await expect(page.getByTestId('library-view')).toBeVisible()
      await expect(paneOf(page)).toHaveCount(0)
      await page.getByTestId(searchTab).click()
      await expect(page.getByTestId('library-view')).toHaveCount(0)
      await expect(page.getByTestId('loved-radio-button')).toBeVisible()

      expect(await positionsOf(page)).toEqual({ top: 0, left: 0 })
    })

    test('the suggestions lie above the row, which stays', async ({ page }) => {
      await openHome(page)
      await page.getByTestId('search-input').fill('nova')
      await expect(page.getByTestId('suggestion-item-4')).toBeVisible()

      const dropdown = page.getByTestId('autocomplete-dropdown')
      const box = await boxOf(dropdown)
      const row = await boxOf(rowOf(page))
      expect(box.y + box.height).toBeGreaterThan(row.y)
      const covered = await dropdown.evaluate((el, rowTop) => {
        const { left, right, bottom } = el.getBoundingClientRect()
        return [left + 10, (left + right) / 2, right - 10].flatMap((x) =>
          [rowTop + 4, bottom - 10].filter((y) => !el.contains(document.elementFromPoint(x, y))),
        )
      }, row.y)
      expect(covered).toEqual([])
      await expect(tilesOf(page)).toHaveCount(albums.length)
    })

    test('an album opened below the suggestions leads back without them', async ({ page }) => {
      await openHome(page)
      await page.route(
        (url: URL) => url.pathname === '/api/search/autocomplete',
        (route) =>
          route.fulfill({
            json: { ...fiveSuggestions, suggestions: fiveSuggestions.suggestions.slice(0, 1) },
          }),
      )
      await page.getByTestId('search-input').fill('nova')
      await expect(page.getByTestId('suggestion-item-0')).toBeVisible()

      const dropdown = await boxOf(page.getByTestId('autocomplete-dropdown'))
      const tile = await boxOf(tilesOf(page).first())
      const below = tile.y + tile.height - 10
      expect(below).toBeGreaterThan(dropdown.y + dropdown.height)
      await page.mouse.click(tile.x + 20, below)
      await expect(page.getByTestId('album-detail-view')).toBeVisible()
      await expect(paneOf(page)).toHaveCount(0)

      await page.getByTestId('page-header-back').click()
      await expect(page.getByTestId('album-detail-view')).toHaveCount(0)
      await expect(page.getByTestId('loved-radio-button')).toBeVisible()
      await expect(page.getByTestId('search-input')).toHaveValue('')
      await expect(page.getByTestId('suggestion-item-0')).toHaveCount(0)
      await expect(tilesOf(page)).toHaveCount(albums.length)
    })

    test('a failed request leaves the row out and home usable', async ({ page }) => {
      await mockHome(page)
      await page.route(onLibraryAlbums, (route) =>
        route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'LMS_UNREACHABLE', message: 'unreachable' }),
        }),
      )
      await page.goto('/')
      await expect(page.getByTestId('loved-radio-button')).toBeEnabled()

      await expect(page.getByTestId('recently-added')).toHaveCount(0)
      await expect(page.getByText('Kürzlich hinzugefügt')).toHaveCount(0)
      await expect(page.getByTestId('left-panel').getByRole('alert')).toHaveCount(0)
      await expect(page.getByTestId('search-input')).toBeEditable()
    })
  })
}

test.describe('recently added on a home too low for its content', () => {
  test.use({ viewport: { width: 375, height: 500 } })

  const scrollToEnd = async (page: Page): Promise<number> =>
    await paneOf(page).evaluate((pane) => {
      pane.scrollTo({ top: pane.scrollHeight })
      return pane.scrollTop
    })

  test('an album leads back to both positions', async ({ page }) => {
    await openHome(page)
    await scrollRowTo(page, 700)
    expect(await scrollToEnd(page)).toBeGreaterThan(50)
    const before = await positionsOf(page)

    await openVisibleAlbumAndReturn(page, 6)

    await expect.poll(() => positionsOf(page)).toEqual(before)
  })

  for (const { name, act } of [
    {
      name: 'typed',
      act: async (page: Page) => {
        await page.getByTestId('search-input').fill('nova')
        await expect(page.getByTestId('suggestion-item-4')).toBeVisible()
      },
    },
    {
      name: 'searched',
      act: async (page: Page) => {
        await page.getByTestId('search-input').fill('nova')
        await page.getByTestId('search-input').press('Enter')
        await expect(page.getByTestId('results-list')).toBeVisible()
      },
    },
  ]) {
    test(`a late config does not scroll what the user has ${name}`, async ({ page }) => {
      await openHome(page)
      await scrollToEnd(page)
      let release = (): void => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route(
        (url: URL) => url.pathname === '/api/config',
        async (route) => {
          await released
          await route.fallback()
        },
      )
      await tilesOf(page).nth(1).dispatchEvent('click')
      await expect(paneOf(page)).toHaveCount(0)
      await page.getByTestId('page-header-back').click()
      await expect(page.getByTestId('album-detail-view')).toHaveCount(0)
      await expect(paneOf(page)).toBeVisible()

      await act(page)
      const settled = page.waitForResponse((response) => response.url().endsWith('/api/config'))
      release()
      await settled
      await page.waitForTimeout(200)

      const pane = page.getByTestId('search-container').locator('> div.overflow-y-auto')
      expect(await pane.evaluate((el) => el.scrollTop)).toBe(0)
    })
  }

  test('a tile focused from below stops clear of the pinned field', async ({ page }) => {
    await openHome(page)
    await scrollToEnd(page)
    await page.getByTestId('personal-radio-button').focus()
    await page.keyboard.press('Shift+Tab')
    await expect(tilesOf(page).nth(LAST)).toBeFocused()

    const field = await boxOf(page.getByTestId('search-field'))
    const tile = await boxOf(tilesOf(page).nth(LAST))
    expect(tile.y).toBeGreaterThanOrEqual(field.y + field.height)
  })

  test('focusing the pinned field and typing in it does not move the page', async ({ page }) => {
    await openHome(page)
    await page.getByTestId('personal-radio-button').focus()
    const scrolled = await scrollToEnd(page)
    expect(scrolled).toBeGreaterThan(50)

    await page.getByTestId('search-input').evaluate((input) => (input as HTMLElement).focus())
    await page.keyboard.type('n')
    await expect(page.getByTestId('min-length-hint')).toBeVisible()

    expect((await positionsOf(page)).top).toBe(scrolled)
  })
})
