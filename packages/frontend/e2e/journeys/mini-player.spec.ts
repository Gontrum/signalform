import { test, expect } from '@playwright/test'
import { captureRequest, setupApiMocks } from '../helpers/mockApi.ts'
import { playingStatusResponse } from '../helpers/fixtures.ts'
import { expectNoInnerHorizontalOverflow } from '../helpers/phoneLayout.ts'

const VIEWPORT = { width: 375, height: 812 }
const MAX_BAR_HEIGHT_PX = 61
const COVER_URL =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/%3E'
const LONG_TITLE =
  'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
const LONG_ARTIST = 'Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz Orchester'

test.describe('Mini player on a phone (375px)', () => {
  test.use({ viewport: VIEWPORT, hasTouch: true, isMobile: true })

  test('a long German track with a cover fits the bar and next skips in place', async ({
    page,
  }) => {
    await setupApiMocks(page, {
      config: { language: 'de' },
      playbackStatus: {
        ...playingStatusResponse,
        currentTrack: {
          ...playingStatusResponse.currentTrack,
          title: LONG_TITLE,
          artist: LONG_ARTIST,
          coverArtUrl: COVER_URL,
        },
      },
    })
    await page.goto('/library')
    await expect(page.getByTestId('mini-player')).toHaveAccessibleName(
      `Läuft gerade ${LONG_TITLE} ${LONG_ARTIST}`,
    )

    const bar = await page.getByTestId('mini-player-bar').boundingBox()
    expect(bar).not.toBeNull()
    expect(bar?.height).toBeLessThanOrEqual(MAX_BAR_HEIGHT_PX)

    const cover = await page.getByTestId('mini-player-cover').boundingBox()
    expect(cover).toMatchObject({ width: 40, height: 40 })

    for (const testid of ['mini-player-playpause', 'mini-player-next']) {
      await expect(page.getByTestId(testid)).toBeInViewport({ ratio: 1 })
      const box = await page.getByTestId(testid).boundingBox()
      expect(box, testid).not.toBeNull()
      expect(box?.width, testid).toBeGreaterThanOrEqual(44)
      expect(box?.height, testid).toBeGreaterThanOrEqual(44)
    }

    for (const testid of ['mini-player-title', 'mini-player-artist']) {
      const text = page.getByTestId(testid)
      await expect(text).toHaveCSS('text-overflow', 'ellipsis')
      const { full, shown } = await text.evaluate((element) => ({
        full: element.scrollWidth,
        shown: element.clientWidth,
      }))
      expect(full, testid).toBeGreaterThan(shown)
      expect(shown, testid).toBeGreaterThan(100)
    }
    await expectNoInnerHorizontalOverflow(page, 'mini player')

    const next = page.getByTestId('mini-player-next')
    await expect(next).toHaveAccessibleName('Zum nächsten Titel springen')
    const url = page.url()
    const skip = captureRequest(page, '/api/playback/next')
    await next.tap()
    await skip
    await expect(next).toBeEnabled()
    expect(page.url()).toBe(url)
  })

  test('without a cover the bar keeps the same height', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatusResponse })
    await page.goto('/library')
    await expect(page.getByTestId('mini-player')).toBeVisible()
    await expect(page.getByTestId('mini-player-cover')).toHaveCount(0)

    const bar = await page.getByTestId('mini-player-bar').boundingBox()
    expect(bar?.height).toBe(MAX_BAR_HEIGHT_PX)
  })
})
