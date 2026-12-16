/**
 * Journey: the library keeps its layout while placeholders give way to the data
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  listenBrainzConfig,
  pagedLibraryAlbumsResponse,
  playingStatusResponse,
  tagAlbumsResponse,
} from '../helpers/fixtures.ts'
import { animationNamesIn, holdResponse } from '../helpers/loadingPlaceholders.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const ALBUMS = '/api/library/albums'
const ARTISTS = '/api/library/artists'
const TIDAL = '/api/tidal/albums'
const FEATURED = '/api/tidal/featured-albums'
const TAGGED = '/api/tags/discogs/albums'

const tidalAlbums = pagedLibraryAlbumsResponse.albums.map(({ id, title, artist, coverArtUrl }) => ({
  id: `1.${id}`,
  title,
  artist,
  coverArtUrl,
}))

const CARD_COVER = '[data-testid="album-navigate-button"] > div:first-child'
const LIST_ROW = '[data-testid="album-list-row"]'
const SKELETON_COVER = '[data-testid="skeleton-cover"]'
const SKELETON_ROW = '[data-testid="skeleton-row"]'

type Case = {
  readonly name: string
  readonly held: string
  readonly path?: string
  readonly storage?: 'list' | 'year' | 'year-list'
  readonly tap?: string
  readonly area?: string
  readonly placeholder: string
  readonly real: string
  readonly hasToggle: boolean
  readonly noFavourites?: boolean
}

const cases: readonly Case[] = [
  {
    name: 'album grid',
    held: ALBUMS,
    placeholder: SKELETON_COVER,
    real: CARD_COVER,
    hasToggle: true,
  },
  {
    name: 'album list',
    held: ALBUMS,
    storage: 'list',
    placeholder: SKELETON_ROW,
    real: LIST_ROW,
    hasToggle: true,
  },
  {
    name: 'album grid by year',
    held: ALBUMS,
    storage: 'year',
    placeholder: SKELETON_COVER,
    real: CARD_COVER,
    hasToggle: true,
  },
  {
    name: 'album list by year',
    held: ALBUMS,
    storage: 'year-list',
    placeholder: SKELETON_ROW,
    real: LIST_ROW,
    hasToggle: true,
  },
  {
    name: 'artist list',
    held: ARTISTS,
    tap: 'browse-mode-artists',
    placeholder: SKELETON_ROW,
    real: '[data-testid="artist-list"] > li',
    hasToggle: false,
  },
  {
    name: 'format tag grid',
    held: TAGGED,
    path: '/library?tag=sacd',
    placeholder: SKELETON_COVER,
    real: '[data-testid="tag-album-cover"]',
    hasToggle: false,
  },
  {
    name: 'Tidal grid',
    held: TIDAL,
    tap: 'source-tidal',
    placeholder: SKELETON_COVER,
    real: CARD_COVER,
    hasToggle: false,
  },
  {
    name: 'Tidal list',
    held: TIDAL,
    storage: 'list',
    tap: 'source-tidal',
    placeholder: SKELETON_ROW,
    real: LIST_ROW,
    hasToggle: false,
  },
  {
    name: 'Tidal featured grid',
    held: FEATURED,
    tap: 'source-tidal',
    area: 'featured-loading-state',
    placeholder: SKELETON_COVER,
    real: CARD_COVER,
    hasToggle: false,
    noFavourites: true,
  },
]

const mockLibrary = async (page: Page, noFavourites = false): Promise<void> => {
  await setupApiMocks(page, {
    config: listenBrainzConfig,
    playbackStatus: playingStatusResponse,
    libraryAlbums: pagedLibraryAlbumsResponse,
    tagAlbums: tagAlbumsResponse,
  })
  const answers = {
    [ARTISTS]: {
      artists: Array.from({ length: 30 }, (_, index) => ({
        id: `a${String(index)}`,
        name: `Artist ${String(index)}`,
      })),
      hasMore: true,
    },
    [TIDAL]: {
      albums: noFavourites ? [] : tidalAlbums,
      totalCount: noFavourites ? 0 : tidalAlbums.length,
    },
    [FEATURED]: { albums: tidalAlbums, totalCount: tidalAlbums.length },
  }
  for (const [path, json] of Object.entries(answers)) {
    await page.route(
      (url: URL) => url.pathname === path,
      (route) => route.fulfill({ json }),
    )
  }
}

const openLoading = async (page: Page, scenario: Case): Promise<() => void> => {
  await page.addInitScript((storage) => {
    if (storage?.endsWith('list')) {
      localStorage.setItem('library-view-mode', 'list')
    }
    if (storage?.startsWith('year')) {
      sessionStorage.setItem('library-sort-by', 'year-newest')
    }
  }, scenario.storage)
  await mockLibrary(page, scenario.noFavourites)
  const release = await holdResponse(page, scenario.held)
  await page.goto(scenario.path ?? '/library')
  if (scenario.tap !== undefined) {
    await page.getByTestId(scenario.tap).click()
  }
  await expect(page.getByTestId(scenario.area ?? 'loading-state')).toBeVisible()
  await expect(page.locator(scenario.placeholder).first()).toBeVisible()
  return release
}

type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const settledBox = async (target: Locator): Promise<Box> =>
  await target.evaluate(async (element) => {
    await document.fonts.ready
    const read = (): Box => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x, y, width, height }
    }
    const isSame = (a: Box, b: Box): boolean =>
      a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
    const isMoving = (): boolean =>
      document
        .getAnimations()
        .some(
          (animation) =>
            animation.playState === 'running' &&
            animation.effect?.getComputedTiming().endTime !== Infinity,
        )

    let last = read()
    for (let still = 0; still < 10;) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const next = read()
      still = isSame(last, next) && !isMoving() ? still + 1 : 0
      last = next
    }
    return last
  })

const expectSameBox = (after: Box, before: Box, what: string): void => {
  for (const edge of ['x', 'y', 'width', 'height'] as const) {
    expect(
      Math.abs(after[edge] - before[edge]),
      `${what} ${edge}: ${String(before[edge])} -> ${String(after[edge])}`,
    ).toBeLessThanOrEqual(1)
  }
}

// The fourth one starts or continues the second line of two and three columns.
const COMPARED = [0, 3] as const

const boxesOf = async (page: Page, selector: string): Promise<readonly Box[]> =>
  await Promise.all(COMPARED.map((index) => settledBox(page.locator(selector).nth(index))))

for (const { width, height } of [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
]) {
  test.describe(`Library skeleton at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } })

    for (const scenario of cases) {
      test(`${scenario.name} does not move when the data arrives`, async ({ page }) => {
        const release = await openLoading(page, scenario)
        const toggle = page.getByTestId('view-toggle')
        await expect(toggle).toHaveCount(scenario.hasToggle ? 1 : 0)
        const before = await boxesOf(page, scenario.placeholder)
        const toggleBefore = scenario.hasToggle ? await settledBox(toggle) : undefined

        release()
        await expect(page.getByTestId(scenario.area ?? 'loading-state')).toHaveCount(0)
        await expect(page.locator(scenario.real).first()).toBeVisible()

        const after = await boxesOf(page, scenario.real)
        COMPARED.forEach((index, position) => {
          expectSameBox(after[position]!, before[position]!, `${scenario.name} #${String(index)}`)
        })
        if (toggleBefore !== undefined) {
          expectSameBox(await settledBox(toggle), toggleBefore, 'view toggle')
        }
      })
    }

    test('missing Tidal favourites only add the heading above the same grid', async ({ page }) => {
      const releaseFavourites = await openLoading(page, {
        name: 'Tidal without favourites',
        held: TIDAL,
        tap: 'source-tidal',
        placeholder: SKELETON_COVER,
        real: CARD_COVER,
        hasToggle: false,
        noFavourites: true,
      })
      const releaseFeatured = await holdResponse(page, FEATURED)
      const before = await settledBox(page.locator(SKELETON_COVER).first())

      releaseFavourites()
      await expect(page.getByTestId('featured-loading-state')).toBeVisible()
      await expect(page.getByTestId('loading-state')).toHaveCount(0)
      const after = await settledBox(page.locator(SKELETON_COVER).first())
      const headingSpace = await page
        .getByTestId('featured-albums-section')
        .locator('h2')
        .evaluate(
          (heading) =>
            heading.getBoundingClientRect().height +
            Number.parseFloat(getComputedStyle(heading).marginBottom),
        )

      expectSameBox(after, { ...before, y: before.y + headingSpace }, 'featured cover')
      releaseFeatured()
    })
  })
}

test.describe('Library skeleton on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  for (const scenario of cases) {
    const area = scenario.area ?? 'loading-state'

    test(`${scenario.name} loads in one vertical scroller without overflow`, async ({ page }) => {
      await openLoading(page, scenario)
      await settledBox(page.getByTestId(area))

      expect(
        (await findVerticalScrollers(page)).filter((testId) => testId !== 'right-panel'),
      ).toEqual(['library-view'])
      await expectNoInnerHorizontalOverflow(page, `${scenario.name} while loading`)
    })

    for (const reducedMotion of ['reduce', 'no-preference'] as const) {
      test(`${scenario.name} with ${reducedMotion}`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion })
        await openLoading(page, scenario)

        const names = new Set(await animationNamesIn(page.getByTestId(area)))
        expect([...names]).toEqual(reducedMotion === 'reduce' ? [] : ['pulse'])
      })
    }
  }
})
