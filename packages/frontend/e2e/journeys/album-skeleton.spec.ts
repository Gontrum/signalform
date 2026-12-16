/**
 * Journey: the album page keeps its layout while placeholders give way to the data
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { LONG_WORD, albumDetailResponse, playingStatusResponse } from '../helpers/fixtures.ts'
import {
  animationNamesIn,
  expectSameBox,
  holdResponse,
  settledBox,
  type Box,
} from '../helpers/loadingPlaceholders.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const TITLES = [
  'Speak to Me',
  'Breathe (In the Air)',
  'On the Run',
  'Time',
  'The Great Gig in the Sky',
  'Money',
  'Us and Them',
  'Any Colour You Like',
  'Brain Damage',
  'Eclipse',
] as const

const album = {
  ...albumDetailResponse,
  title: 'Dark Side of the Moon',
  artist: 'Pink Floyd',
  releaseYear: 1973,
  tracks: TITLES.map((title, index) => ({
    id: String(index + 1),
    trackNumber: index + 1,
    title,
    artist: 'Pink Floyd',
    duration: 180 + index,
    url: `file:///music/${String(index + 1)}.flac`,
    audioQuality: {
      format: 'FLAC',
      bitrate: 1411000,
      sampleRate: 44100,
      bitDepth: 16,
      lossless: true,
    },
  })),
}

const TIDAL_PATH = '/api/tidal/albums/4.0'

const tidalAlbum = {
  id: '4.0',
  title: album.title,
  artist: album.artist,
  coverArtUrl: album.coverArtUrl,
  totalCount: TITLES.length,
  tracks: TITLES.map((title, index) => ({
    id: `4.0.${String(index)}`,
    trackNumber: index + 1,
    title,
    url: `tidal://${String(index + 1)}.flc`,
    duration: 180 + index,
  })),
}

const openLoading = async (
  page: Page,
  {
    language = 'en',
    tidal = false,
    artist = album.artist,
    title = album.title,
  }: {
    readonly language?: 'en' | 'de'
    readonly tidal?: boolean
    readonly artist?: string
    readonly title?: string
  } = {},
): Promise<() => void> => {
  await setupApiMocks(page, {
    albumDetail: { ...album, artist, title },
    config: { language },
    playbackStatus: playingStatusResponse,
  })
  await page.route(
    (url: URL) => url.pathname === TIDAL_PATH,
    (route) => route.fulfill({ json: tidalAlbum }),
  )
  const release = await holdResponse(page, tidal ? TIDAL_PATH : '/api/album/42')
  await page.goto(tidal ? '/album/4.0' : '/album/42')
  await expect(page.getByTestId('loading-state').getByRole('status')).toHaveText(
    language === 'de' ? 'Wird geladen…' : 'Loading…',
  )
  return release
}

const textWidthOf = (target: Locator): Promise<number> =>
  target.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    return range.getBoundingClientRect().width
  })

const rowsIn = (area: Locator, row: string): readonly Locator[] =>
  [0, 3].map((index) => area.getByTestId(row).nth(index))

const boxesOf = async (
  page: Page,
  area: string,
  cover: string,
  row: string,
): Promise<readonly Box[]> => {
  const content = page.getByTestId(area)
  return await Promise.all([content.getByTestId(cover), ...rowsIn(content, row)].map(settledBox))
}

for (const { width, height } of [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
]) {
  test.describe(`Album skeleton at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } })

    test('cover and track rows do not move when the album arrives', async ({ page }) => {
      const release = await openLoading(page)
      const before = await boxesOf(page, 'loading-state', 'skeleton-cover', 'skeleton-row')

      release()
      await expect(page.getByTestId('loading-state')).toHaveCount(0)
      await expect(page.getByTestId('track-row')).toHaveCount(TITLES.length)

      const after = await boxesOf(page, 'album-detail-content', 'album-cover', 'track-row')
      for (const [index, what] of ['cover', 'first row', 'fourth row'].entries()) {
        expectSameBox(after[index]!, before[index]!, what)
      }
    })

    test('loads in one vertical scroller without overflow', async ({ page }) => {
      await openLoading(page)
      await settledBox(page.getByTestId('loading-state'))

      expect(
        (await findVerticalScrollers(page)).filter((testId) => testId !== 'right-panel'),
      ).toEqual(['album-detail-view'])
      await expectNoInnerHorizontalOverflow(page, 'album while loading')
    })
  })
}

test.describe('Album skeleton header on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  for (const language of ['en', 'de'] as const) {
    test(`title, artist and buttons keep their place in ${language}`, async ({ page }) => {
      const release = await openLoading(page, { language, title: 'Animals' })
      const loading = page.getByTestId('loading-state')
      const before = await Promise.all(
        [
          loading.getByTestId('skeleton-album-title'),
          loading.getByTestId('skeleton-artist'),
          loading.getByTestId('skeleton-button').nth(0),
          loading.getByTestId('skeleton-button').nth(1),
          ...rowsIn(loading, 'skeleton-row'),
        ].map(settledBox),
      )

      release()
      const content = page.getByTestId('album-detail-content')
      await expect(content).toBeVisible()
      const after = await Promise.all(
        [
          content.getByTestId('album-title'),
          content.getByTestId('artist-link-button'),
          content.getByTestId('play-album-button'),
          content.getByTestId('add-album-to-queue-button'),
          ...rowsIn(content, 'track-row'),
        ].map(settledBox),
      )

      const [playButton, queueButton] = [after[2]!, after[3]!]
      expect(
        await textWidthOf(content.getByTestId('album-title')),
        'a title wider than the buttons widens the centred column, which no placeholder can foresee',
      ).toBeLessThan(queueButton.x + queueButton.width - playButton.x)

      const names = ['title', 'artist', 'play button', 'queue button', 'first row', 'fourth row']
      for (const [index, what] of names.entries()) {
        expectSameBox(after[index]!, before[index]!, `${language} ${what}`)
      }
    })
  }

  test('a Tidal album, which has no year, does not move its rows', async ({ page }) => {
    const release = await openLoading(page, { tidal: true })
    const before = await boxesOf(page, 'loading-state', 'skeleton-cover', 'skeleton-row')

    release()
    await expect(page.getByTestId('track-row')).toHaveCount(TITLES.length)
    await expect(page.getByTestId('album-year')).toHaveCount(0)

    const after = await boxesOf(page, 'album-detail-content', 'album-cover', 'track-row')
    for (const [index, what] of ['cover', 'first row', 'fourth row'].entries()) {
      expectSameBox(after[index]!, before[index]!, `Tidal ${what}`)
    }
  })
})

test.describe('Album skeleton beside a long artist name', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('cover, title and rows keep their place', async ({ page }) => {
    const release = await openLoading(page, { artist: LONG_WORD })
    const before = await boxesOf(page, 'loading-state', 'skeleton-cover', 'skeleton-row')
    const title = await settledBox(page.getByTestId('skeleton-album-title'))

    release()
    await expect(page.getByTestId('artist-link-button')).toHaveText(LONG_WORD)

    const after = await boxesOf(page, 'album-detail-content', 'album-cover', 'track-row')
    for (const [index, what] of ['cover', 'first row', 'fourth row'].entries()) {
      expectSameBox(after[index]!, before[index]!, what)
    }
    const loadedTitle = await settledBox(page.getByTestId('album-title'))
    expectSameBox({ ...loadedTitle, width: title.width }, title, 'title position')
  })
})

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`Album skeleton with ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await openLoading(page)

    const names = new Set(await animationNamesIn(page.getByTestId('loading-state')))
    expect([...names]).toEqual(reducedMotion === 'reduce' ? [] : ['pulse'])
  })
}
