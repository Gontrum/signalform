/**
 * Journey: the artist page keeps its layout while placeholders give way to the data
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  LONG_WORD,
  artistEnrichmentResponse,
  artistTopAlbumsResponse,
  playingStatusResponse,
} from '../helpers/fixtures.ts'
import {
  animationNamesIn,
  expectSameBox,
  holdResponse,
  settledBox,
  type Box,
} from '../helpers/loadingPlaceholders.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const ARTIST_PATH = '/api/artist/by-name'
const TOP_TRACKS_PATH = '/api/artist/top-tracks'
const ENRICHMENT_PATH = '/api/enrichment/artist'
const IMAGE_PATH = '/api/enrichment/artist/images'

const LONG_NAME = 'Godspeed You! Black Emperor and the Silver Mt. Zion Memorial Orchestra'

const HERO_IMAGE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>')}`

const albumsOf = (artist: string): readonly { readonly [key: string]: string }[] =>
  Array.from({ length: 12 }, (_, index) => ({
    id: `album-${String(index)}`,
    albumId: String(index + 1),
    title: `Album ${String(index + 1)}`,
    artist,
    source: 'local',
  }))

const topTracksOf = (artist: string, count: number) => ({
  artist,
  tracks: Array.from({ length: count }, (_, index) => ({
    id: `top-${String(index + 1)}`,
    title: `Top Track ${String(index + 1)}`,
    artist,
    album: `Album ${String(index + 1)}`,
    url: `file:///music/${String(index + 1)}.flac`,
    source: 'local',
    playcount: 1000 - index,
    listeners: 500 - index,
    rank: index + 1,
  })),
})

type Scenario = {
  readonly language?: 'en' | 'de'
  readonly name?: string
  readonly trackCount?: number
}

type Held = {
  readonly artist: () => void
  readonly topTracks: () => void
  readonly enrichment: () => void
  readonly image: () => void
}

const openLoading = async (
  page: Page,
  { language = 'en', name = 'Mara Voss', trackCount = 15 }: Scenario = {},
): Promise<Held> => {
  await setupApiMocks(page, {
    config: { language },
    playbackStatus: playingStatusResponse,
    artistByName: { localAlbums: albumsOf(name), tidalAlbums: [] },
    artistTopTracks: topTracksOf(name, trackCount),
    artistTopAlbums: artistTopAlbumsResponse,
    artistEnrichment: { ...artistEnrichmentResponse, name },
    artistImages: { imageUrl: HERO_IMAGE },
  })
  const held: Held = {
    artist: await holdResponse(page, ARTIST_PATH),
    topTracks: await holdResponse(page, TOP_TRACKS_PATH),
    enrichment: await holdResponse(page, ENRICHMENT_PATH),
    image: await holdResponse(page, IMAGE_PATH),
  }
  await page.goto(`/artist/unified?name=${encodeURIComponent(name)}`)
  await expect(page.getByTestId('loading-state').getByRole('status')).toHaveText(
    language === 'de' ? 'Wird geladen…' : 'Loading…',
  )
  return held
}

const showHeldPage = async (page: Page, held: Held): Promise<void> => {
  held.artist()
  await expect(page.getByTestId('loading-state')).toHaveCount(0)
  await expect(page.getByTestId('top-tracks-loading')).toBeVisible()
  await expect(page.getByTestId('enrichment-skeleton')).toBeVisible()
}

const WHITE_AT_20_PERCENT = [255, 255, 255, 51]

const backgroundPixelsOf = (bars: Locator): Promise<readonly (readonly number[])[]> =>
  bars.evaluateAll((elements) =>
    elements.map((element) => {
      const context = document.createElement('canvas').getContext('2d')!
      context.fillStyle = getComputedStyle(element).backgroundColor
      context.fillRect(0, 0, 1, 1)
      return Array.from(context.getImageData(0, 0, 1, 1).data)
    }),
  )

const albumCover = (page: Page): Locator =>
  page.getByTestId('local-album-item').first().locator('.aspect-square')

const sectionParts = (page: Page, row: string): Readonly<Record<string, Locator>> => {
  const rows = page.getByTestId('top-tracks-section').getByTestId(row)
  return { 'first row': rows.nth(0), 'fourth row': rows.nth(3), 'first cover': albumCover(page) }
}

const boxesOf = async (
  parts: Readonly<Record<string, Locator>>,
): Promise<Readonly<Record<string, Box>>> =>
  Object.fromEntries(
    await Promise.all(
      Object.entries(parts).map(async ([what, part]) => [what, await settledBox(part)] as const),
    ),
  )

const expectSameBoxes = (
  after: Readonly<Record<string, Box>>,
  before: Readonly<Record<string, Box>>,
): void => {
  expect(Object.keys(after)).toEqual(Object.keys(before))
  for (const [what, box] of Object.entries(before)) {
    expectSameBox(after[what]!, box, what)
  }
}

const expectPageKeepsSkeletonLayout = async (page: Page, held: Held): Promise<void> => {
  const loading = page.getByTestId('loading-state')
  const before = await boxesOf({
    name: loading.getByTestId('skeleton-artist-name'),
    'radio button': loading.getByTestId('skeleton-hero').getByTestId('skeleton-button'),
    'first row': loading.getByTestId('skeleton-row').nth(0),
    'sort chip': loading.getByTestId('skeleton-sort').getByTestId('skeleton-button').nth(1),
    'first cover': loading.getByTestId('skeleton-cover').first(),
  })

  await showHeldPage(page, held)

  const after = await boxesOf({
    name: page.getByTestId('artist-name'),
    'radio button': page.getByTestId('artist-radio-button'),
    'first row': page.getByTestId('top-tracks-loading').getByTestId('skeleton-row').nth(0),
    'sort chip': page.getByTestId('artist-sort-popularity'),
    'first cover': albumCover(page),
  })
  expectSameBoxes(after, before)
}

for (const { width, height } of [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
]) {
  test.describe(`Artist skeleton at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } })

    test('nothing moves when the artist arrives', async ({ page }) => {
      await expectPageKeepsSkeletonLayout(page, await openLoading(page))
    })

    test('nothing moves when the hero image is there before the artist', async ({ page }) => {
      const held = await openLoading(page)
      held.image()
      await expect(page.getByTestId('skeleton-hero')).toHaveAttribute('style', /background-image/)

      await expectPageKeepsSkeletonLayout(page, held)
      await expect(page.getByTestId('artist-hero')).toHaveAttribute('style', /background-image/)
    })

    test('nothing moves when fifteen top tracks arrive', async ({ page }) => {
      const held = await openLoading(page)
      await showHeldPage(page, held)
      const before = await boxesOf(sectionParts(page, 'skeleton-row'))

      held.topTracks()
      await expect(page.getByTestId('track-row')).toHaveCount(15)
      await expect(page.getByTestId('top-tracks-add-all-button')).toBeVisible()

      expectSameBoxes(await boxesOf(sectionParts(page, 'track-row')), before)
    })
  })
}

test.describe('Artist skeleton on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('nothing moves in German', async ({ page }) => {
    await expectPageKeepsSkeletonLayout(page, await openLoading(page, { language: 'de' }))
  })

  for (const [what, longName] of [
    ['a name that wraps', LONG_NAME],
    ['a name of one long word', LONG_WORD],
  ] as const) {
    test(`${what} keeps its height`, async ({ page }) => {
      const held = await openLoading(page, { name: longName })
      const name = await settledBox(page.getByTestId('skeleton-artist-name'))
      expect(name.height).toBeGreaterThan(70)

      await expectPageKeepsSkeletonLayout(page, held)
    })
  }

  test('the bar of one long word stays inside the hero', async ({ page }) => {
    await openLoading(page, { name: LONG_WORD })
    const hero = await settledBox(page.getByTestId('skeleton-hero'))
    const lines = await page
      .getByTestId('skeleton-artist-name')
      .locator('> span')
      .evaluate((bar) => Array.from(bar.getClientRects(), ({ left, right }) => ({ left, right })))

    expect(lines.length).toBeGreaterThan(1)
    for (const { left, right } of lines) {
      expect(left).toBeGreaterThanOrEqual(hero.x - 0.5)
      expect(right).toBeLessThanOrEqual(hero.x + hero.width + 0.5)
    }
  })

  test('its name and labels take up space without being visible', async ({ page }) => {
    await openLoading(page)
    const labels = page.getByTestId('loading-state').getByTestId('skeleton-label')

    await expect(labels).toHaveText(['Mara Voss', 'Artist Radio', 'Sort', 'Year', 'Popular', 'A-Z'])
    for (const label of await labels.all()) {
      await expect(label).toBeHidden()
      expect((await settledBox(label)).width).toBeGreaterThan(10)
    }
  })

  test('loads in one vertical scroller without overflow', async ({ page }) => {
    await openLoading(page)
    await settledBox(page.getByTestId('loading-state'))

    expect(
      (await findVerticalScrollers(page)).filter((testId) => testId !== 'right-panel'),
    ).toEqual(['unified-artist-view'])
    await expectNoInnerHorizontalOverflow(page, 'artist while loading')
  })
})

test('the placeholders on the hero image are translucent white', async ({ page }) => {
  const held = await openLoading(page)
  held.image()
  const hero = page.getByTestId('skeleton-hero')
  await expect(hero).toHaveAttribute('style', /background-image/)

  const name = hero.getByTestId('skeleton-artist-name').locator('> span')
  const radio = hero.getByTestId('skeleton-button')
  const bio = hero.locator('[aria-hidden="true"] > .animate-pulse')
  expect(await backgroundPixelsOf(name)).toEqual([WHITE_AT_20_PERCENT])
  expect(await backgroundPixelsOf(radio)).toEqual([WHITE_AT_20_PERCENT])
  expect(await backgroundPixelsOf(bio)).toEqual(
    Array.from({ length: 3 }, () => WHITE_AT_20_PERCENT),
  )

  await showHeldPage(page, held)

  await expect(page.getByTestId('artist-hero')).toHaveAttribute('style', /background-image/)
  expect(
    await backgroundPixelsOf(page.getByTestId('enrichment-skeleton').locator('.animate-pulse')),
  ).toEqual(Array.from({ length: 3 }, () => WHITE_AT_20_PERCENT))
})

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`Artist skeleton with ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await openLoading(page)

    const names = new Set(await animationNamesIn(page.getByTestId('loading-state')))
    expect([...names]).toEqual(reducedMotion === 'reduce' ? [] : ['pulse'])
  })
}
