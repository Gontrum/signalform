import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { albumDetailResponse, playingStatusResponse } from '../helpers/fixtures.ts'

const LONG_WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
const TRACK_COUNT = 20

const makeTrack = (trackNumber: number, name: string) => ({
  id: String(trackNumber),
  trackNumber,
  title: name,
  artist: name,
  duration: 35999,
  url: `file:///music/${String(trackNumber)}.flac`,
  audioQuality: {
    format: 'FLAC',
    bitrate: 1411000,
    sampleRate: 96000,
    bitDepth: 24,
    lossless: true,
  },
})

const openAlbum = async (
  page: Page,
  tracks: readonly ReturnType<typeof makeTrack>[],
  language: 'en' | 'de' = 'en',
): Promise<void> => {
  await setupApiMocks(page, {
    albumDetail: { ...albumDetailResponse, tracks },
    config: { language },
    playbackStatus: playingStatusResponse,
  })
  await page.goto('/album/42')
  await expect(page.getByTestId('track-row')).toHaveCount(tracks.length)
}

test.describe('Album track rows on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const language of ['en', 'de'] as const) {
    test(`a long unbroken title never widens the ${language} album`, async ({ page }) => {
      await openAlbum(page, [makeTrack(100, LONG_WORD)], language)

      const { scrollWidth, clientWidth } = await page
        .getByTestId('album-detail-view')
        .evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }))
      expect(scrollWidth).toBe(clientWidth)

      const title = await page
        .getByTestId('track-row-title')
        .evaluate((el) => ({ full: el.scrollWidth, shown: el.clientWidth }))
      expect(title.full).toBeGreaterThan(title.shown)
      expect(title.shown).toBeGreaterThan(100)

      const row = await page.getByTestId('track-row').boundingBox()
      for (const testid of [
        'track-row-number',
        'quality-badge',
        'track-row-duration',
        'track-row-add-to-queue',
      ]) {
        const box = await page.getByTestId('track-row').getByTestId(testid).boundingBox()
        expect(box, testid).not.toBeNull()
        expect(box?.x ?? 0, testid).toBeGreaterThanOrEqual(row?.x ?? 0)
        expect((box?.x ?? 0) + (box?.width ?? 0), testid).toBeLessThanOrEqual(
          (row?.x ?? 0) + (row?.width ?? 0),
        )
      }
    })
  }

  test('the last row can be scrolled clear of the bottom bars and tapped', async ({ page }) => {
    await openAlbum(
      page,
      Array.from({ length: TRACK_COUNT }, (_, index) =>
        makeTrack(index + 1, `Track ${String(index + 1)}`),
      ),
    )
    const lastRow = page.getByTestId('track-row').last()
    await expect(page.getByTestId('mini-player')).toBeVisible()

    await page.getByTestId('album-detail-view').evaluate((el) => {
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
