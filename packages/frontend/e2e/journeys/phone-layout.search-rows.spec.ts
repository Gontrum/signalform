import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { localAlbumSearchResult, localTrack, playingStatusResponse } from '../helpers/fixtures.ts'

const LONG_WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
const TRACK_COUNT = 20

const longTrack = {
  ...localTrack,
  id: 'track-long',
  title: LONG_WORD,
  artist: LONG_WORD,
  album: LONG_WORD,
  duration: 35999,
  availableSources: [
    { source: 'local' as const, url: localTrack.url },
    { source: 'qobuz' as const, url: 'qobuz://1' },
    { source: 'tidal' as const, url: 'tidal://1.flc' },
  ],
}

const manyTracks = Array.from({ length: TRACK_COUNT }, (_, index) => ({
  ...localTrack,
  id: `track-${String(index + 1)}`,
  title: `Local Test Track ${String(index + 1)}`,
  url: `file:///music/${String(index + 1)}.flac`,
}))

const openResults = async (
  page: Page,
  tracks: readonly (typeof localTrack)[],
  language: 'en' | 'de' = 'en',
): Promise<void> => {
  await setupApiMocks(page, {
    search: {
      tracks,
      albums: [{ ...localAlbumSearchResult, title: LONG_WORD, artist: LONG_WORD }],
      artists: [],
      tags: [],
      query: 'test',
      totalResults: tracks.length + 1,
    },
    config: { language },
    playbackStatus: playingStatusResponse,
  })
  await page.goto('/?q=test&full=true')
  await expect(page.getByTestId('track-row')).toHaveCount(tracks.length)
}

test.describe('Search track rows on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const language of ['en', 'de'] as const) {
    test(`long unbroken names never widen the ${language} results`, async ({ page }) => {
      await openResults(page, [longTrack], language)

      for (const testid of ['full-results-list', 'results-list']) {
        const { scrollWidth, clientWidth } = await page
          .getByTestId(testid)
          .evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }))
        expect(scrollWidth, testid).toBe(clientWidth)
      }

      const title = await page
        .getByTestId('track-row-title')
        .evaluate((el) => ({ full: el.scrollWidth, shown: el.clientWidth }))
      expect(title.full).toBeGreaterThan(title.shown)
      expect(title.shown).toBeGreaterThan(100)

      const row = await page.getByTestId('track-row').boundingBox()
      for (const testid of ['quality-badge', 'track-row-duration', 'track-row-add-to-queue']) {
        const box = await page.getByTestId('track-row').getByTestId(testid).boundingBox()
        expect(box?.x ?? 0, testid).toBeGreaterThanOrEqual(row?.x ?? 0)
        expect((box?.x ?? 0) + (box?.width ?? 0), testid).toBeLessThanOrEqual(
          (row?.x ?? 0) + (row?.width ?? 0),
        )
      }
    })
  }

  test('the last row can be scrolled clear of the bottom bars and tapped', async ({ page }) => {
    await openResults(page, manyTracks)
    const lastRow = page.getByTestId('track-row').last()
    await expect(page.getByTestId('mini-player')).toBeVisible()

    await page.getByTestId('full-results-list').evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })

    const row = await lastRow.boundingBox()
    const nav = await page.getByTestId('bottom-nav').boundingBox()
    const miniPlayer = await page.getByTestId('mini-player').boundingBox()
    expect(row).not.toBeNull()
    expect(nav).not.toBeNull()
    expect(miniPlayer).not.toBeNull()
    expect((row?.y ?? 0) + (row?.height ?? 0)).toBeLessThanOrEqual(
      Math.min(nav?.y ?? 0, miniPlayer?.y ?? 0),
    )
    expect(row?.y).toBeGreaterThan(0)

    const play = page.waitForRequest('**/api/queue/insert-and-play')
    await lastRow.getByTestId('track-row-play').tap()
    expect((await play).postDataJSON()).toEqual({
      trackUrls: [`file:///music/${String(TRACK_COUNT)}.flac`],
    })
  })
})
