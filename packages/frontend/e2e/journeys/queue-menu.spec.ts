/**
 * Journey: the "more" menu of track rows and albums
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { captureRequest, setupApiMocks } from '../helpers/mockApi.ts'
import {
  albumDetailResponse,
  localTrack,
  localTrackSearchResponse,
  pagedLibraryAlbumsResponse,
  playingStatusResponse,
} from '../helpers/fixtures.ts'
import { expectNoInnerHorizontalOverflow } from '../helpers/phoneLayout.ts'

const MIN_TARGET_PX = 44
const TRACK_COUNT = 20

const urlOf = (index: number): string => `file:///music/${String(index + 1)}.flac`

const indices = Array.from({ length: TRACK_COUNT }, (_, index) => index)

const SCREENS = [
  {
    name: 'search results',
    path: '/?q=test&full=true',
    itemIds: ['queue-menu-play-next', 'queue-menu-add-to-end'],
    mocks: {
      search: {
        ...localTrackSearchResponse,
        tracks: indices.map((index) => ({
          ...localTrack,
          id: `track-${String(index)}`,
          title: `Title ${String(index + 1)}`,
          url: urlOf(index),
        })),
      },
    },
  },
  {
    name: 'album page',
    path: '/album/42',
    itemIds: ['queue-menu-play-next', 'queue-menu-add-to-end', 'queue-menu-play-only'],
    mocks: {
      albumDetail: {
        ...albumDetailResponse,
        tracks: indices.map((index) => ({
          id: String(index),
          trackNumber: index + 1,
          title: `Title ${String(index + 1)}`,
          artist: 'Artist',
          duration: 240,
          url: urlOf(index),
        })),
      },
    },
  },
] as const

type Screen = (typeof SCREENS)[number]

const openScreen = async (page: Page, { path, mocks }: Screen): Promise<void> => {
  await setupApiMocks(page, { ...mocks, playbackStatus: playingStatusResponse })
  await page.goto(path)
  await expect(page.getByTestId('track-row-menu')).toHaveCount(TRACK_COUNT)
  await expect(page.getByTestId('mini-player')).toBeVisible()
}

const menuItems = (page: Page): Locator =>
  page.getByTestId('queue-menu-items').getByRole('menuitem')

const expectUsableItems = async (page: Page, itemIds: readonly string[]): Promise<void> => {
  await expect(menuItems(page)).toHaveCount(itemIds.length)
  const measured = await menuItems(page).evaluateAll((items) =>
    items.map((item) => {
      const { left, right, top, bottom, height } = item.getBoundingClientRect()
      const corners = [
        [left + 4, top + 4],
        [right - 4, top + 4],
        [left + 4, bottom - 4],
        [right - 4, bottom - 4],
      ] as const
      return {
        testId: item.getAttribute('data-testid'),
        height,
        isInside:
          left >= 0 && top >= 0 && right <= window.innerWidth && bottom <= window.innerHeight,
        isOnTop: corners.every(([x, y]) => document.elementFromPoint(x, y) === item),
      }
    }),
  )

  expect(measured.map(({ testId }) => testId)).toEqual(itemIds)
  for (const { testId, height, isInside, isOnTop } of measured) {
    expect(height, `${String(testId)} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
    expect(isInside, `${String(testId)} inside the viewport`).toBe(true)
    expect(isOnTop, `${String(testId)} not covered`).toBe(true)
  }
}

test.describe('Queue menu on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const screen of SCREENS) {
    for (const { position, index } of [
      { position: 'first', index: 0 },
      { position: 'last', index: TRACK_COUNT - 1 },
    ]) {
      test(`${screen.name}: the menu of the ${position} row is reachable and plays it next`, async ({
        page,
      }) => {
        await openScreen(page, screen)
        const trigger = page.getByTestId('track-row-menu').nth(index)
        await trigger.scrollIntoViewIfNeeded()

        await trigger.tap()

        await expectUsableItems(page, screen.itemIds)
        await expectNoInnerHorizontalOverflow(page, `${screen.name} with open menu`)

        const request = captureRequest(page, '/api/queue/insert-next')
        await page.getByTestId('queue-menu-play-next').tap()
        expect((await request).postDataJSON()).toEqual({ trackUrls: [urlOf(index)] })
        await expect(page.getByTestId('toast')).toHaveText('Plays next')
        await expect(page.getByTestId('queue-menu-items')).toHaveCount(0)
      })
    }
  }

  test('a tap on the mini player or the tab bar only closes the menu', async ({ page }) => {
    await openScreen(page, SCREENS[0])

    for (const testId of ['bottom-nav-library', 'mini-player', 'back-button']) {
      await page.getByTestId('track-row-menu').first().tap()
      await expect(page.getByTestId('queue-menu-items')).toBeVisible()
      const box = await page.getByTestId(testId).boundingBox()
      if (box === null) {
        throw new Error(`${testId} is not rendered`)
      }

      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)

      await expect(page.getByTestId('queue-menu-items')).toHaveCount(0)
      expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(SCREENS[0].path)
    }
  })

  test('"Play only this track" sends one url', async ({ page }) => {
    await openScreen(page, SCREENS[1])
    const request = captureRequest(page, '/api/queue/insert-and-play')

    await page.getByTestId('track-row-menu').nth(2).tap()
    await page.getByTestId('queue-menu-play-only').tap()

    expect((await request).postDataJSON()).toEqual({ trackUrls: [urlOf(2)] })
  })

  test('the menu of an album card is visible without hover and plays the album next', async ({
    page,
  }) => {
    await setupApiMocks(page, { libraryAlbums: pagedLibraryAlbumsResponse })
    await page.goto('/library')
    const trigger = page.getByTestId('album-card-menu').first()
    await expect(page.getByTestId('album-hover-overlay').first()).toHaveCSS('opacity', '1')
    await expect(page.getByTestId('play-album-button').first()).toBeHidden()

    await trigger.tap()

    await expectUsableItems(page, ['queue-menu-play-next', 'queue-menu-add-to-end'])
    const request = captureRequest(page, '/api/queue/insert-album-next')
    await page.getByTestId('queue-menu-play-next').tap()
    expect((await request).postDataJSON()).toEqual({
      albumId: pagedLibraryAlbumsResponse.albums[0]?.id,
    })
    expect(new URL(page.url()).pathname).toBe('/library')
  })
})

test.describe('Album card on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('a tap on the cover opens the album and never plays it', async ({ page }) => {
    await setupApiMocks(page, { libraryAlbums: pagedLibraryAlbumsResponse })
    await page.goto('/library')
    const cover = await page.getByTestId('album-hover-overlay').first().boundingBox()
    if (cover === null) {
      throw new Error('no album cover')
    }
    const played: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/api/playback/play-album')) {
        played.push(request.url())
      }
    })

    // Left of the centre, where the play button sits on a desktop.
    await page.touchscreen.tap(cover.x + cover.width / 2 - 26, cover.y + cover.height / 2)

    await expect(page.getByTestId('album-detail-view')).toBeVisible()
    expect(played).toEqual([])
  })
})

test.describe('Queue menu in a very short viewport', () => {
  test.use({ viewport: { width: 667, height: 260 } })

  test('stays inside and scrolls to its last item', async ({ page }) => {
    await openScreen(page, SCREENS[1])
    const trigger = page.getByTestId('track-row-menu').nth(5)
    await trigger.evaluate((element) => element.scrollIntoView({ block: 'center' }))

    await trigger.click()

    const box = await page.getByTestId('queue-menu-items').boundingBox()
    expect(box?.y).toBeGreaterThanOrEqual(0)
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(260)
    await page.keyboard.press('End')
    await expect(page.getByTestId('queue-menu-play-only')).toBeFocused()
    await expect(page.getByTestId('queue-menu-play-only')).toBeInViewport({ ratio: 1 })
  })
})

test.describe('Queue menu on a desktop (1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  for (const key of ['Enter', 'Space'] as const) {
    test(`${key} on the trigger of a library list row opens the menu and does not navigate`, async ({
      page,
    }) => {
      await setupApiMocks(page, { libraryAlbums: pagedLibraryAlbumsResponse })
      await page.goto('/library')
      await page.getByTestId('list-view-button').click()
      const trigger = page.getByTestId('list-row-menu').first()
      await trigger.focus()

      await page.keyboard.press(key)

      await expect(page.getByTestId('queue-menu-play-next')).toBeFocused()
      await page.mouse.move(0, 0)
      await expect(trigger).toHaveCSS('opacity', '1')
      await expectUsableItems(page, ['queue-menu-play-next', 'queue-menu-add-to-end'])
      expect(new URL(page.url()).pathname).toBe('/library')

      await page.keyboard.press('Escape')
      await expect(page.getByTestId('queue-menu-items')).toHaveCount(0)
      await expect(trigger).toBeFocused()
    })
  }

  test('an album card keeps its overlay while its menu is open', async ({ page }) => {
    await setupApiMocks(page, { libraryAlbums: pagedLibraryAlbumsResponse })
    await page.goto('/library')
    const card = page.getByTestId('album-card').first()
    await expect(card.getByTestId('album-hover-overlay')).toHaveCSS('opacity', '0')
    await card.hover()

    await card.getByTestId('album-card-menu').click()
    await page.mouse.move(0, 0)
    await expect(page.getByTestId('queue-menu-play-next')).toBeFocused()

    await expect(card.getByTestId('album-hover-overlay')).toHaveCSS('opacity', '1')
  })
})
