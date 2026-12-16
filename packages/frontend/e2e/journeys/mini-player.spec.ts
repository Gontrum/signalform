import { test, expect, type Page } from '@playwright/test'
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

const SERVER_TIMEOUT = 'Music server did not respond in time. Please try again.'

const longGermanTrack = {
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
}

const failPlaybackAction = async (
  page: Page,
  action: 'next' | 'pause',
  message: string,
): Promise<void> => {
  await page.route(
    (url: URL) => url.pathname === `/api/playback/${action}`,
    (route) => route.fulfill({ status: 503, json: { message } }),
  )
}

const NARROW_VIEWPORT = { width: 320, height: 812 }

const barHeight = async (page: Page): Promise<number | undefined> =>
  (await page.getByTestId('mini-player-bar').boundingBox())?.height

const textWidths = async (
  page: Page,
  testid: string,
): Promise<{ readonly full: number; readonly shown: number }> =>
  await page.getByTestId(testid).evaluate((element) => ({
    full: element.scrollWidth,
    shown: element.clientWidth,
  }))

test.describe('Mini player on a phone (375px)', () => {
  test.use({ viewport: VIEWPORT, hasTouch: true, isMobile: true })

  test('a long German track with a cover fits the bar and next skips in place', async ({
    page,
  }) => {
    await setupApiMocks(page, longGermanTrack)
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
      const { full, shown } = await textWidths(page, testid)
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

  test('a failed pause takes the place of the artist until it expires', async ({ page }) => {
    await setupApiMocks(page, longGermanTrack)
    await failPlaybackAction(page, 'pause', 'unreachable')
    await page.goto('/library')
    await expect(page.getByTestId('mini-player-artist')).toHaveText(LONG_ARTIST)

    await page.getByTestId('mini-player-playpause').tap()

    const error = page.getByTestId('mini-player-error')
    await expect(error).toBeVisible()
    await expect(error).toHaveText('Pause: fehlgeschlagen')
    await expect(page.getByTestId('mini-player-artist')).toHaveCount(0)
    await expect(page.getByTestId('mini-player-title')).toHaveText(LONG_TITLE)
    expect(await barHeight(page)).toBe(MAX_BAR_HEIGHT_PX)
    await expectNoInnerHorizontalOverflow(page, 'mini player with an error')

    await expect(error).toHaveCount(0, { timeout: 7000 })
    await expect(page.getByTestId('mini-player-artist')).toHaveText(LONG_ARTIST)
    expect(await barHeight(page)).toBe(MAX_BAR_HEIGHT_PX)
  })

  test('a server timeout while skipping is fully shown beside the cover', async ({ page }) => {
    await setupApiMocks(page, longGermanTrack)
    await failPlaybackAction(page, 'next', SERVER_TIMEOUT)
    await page.goto('/library')
    await expect(page.getByTestId('mini-player-cover')).toBeVisible()

    await page.getByTestId('mini-player-next').tap()

    await expect(page.getByTestId('mini-player-error')).toHaveText('Weiter: Server antwortet nicht')
    await expect(page.getByTestId('mini-player-cover')).toBeVisible()
    const { full, shown } = await textWidths(page, 'mini-player-error')
    expect(full).toBeLessThanOrEqual(shown)
    expect(await barHeight(page)).toBe(MAX_BAR_HEIGHT_PX)
  })

  test('an error longer than the line at 320px is ellipsised and announced in full', async ({
    page,
  }) => {
    await page.setViewportSize(NARROW_VIEWPORT)
    const message = 'Weiter: Server antwortet nicht'
    await setupApiMocks(page, longGermanTrack)
    await failPlaybackAction(page, 'next', SERVER_TIMEOUT)
    await page.goto('/library')
    const alert = page.getByTestId('mini-player-bar').getByRole('alert')
    await expect(alert).toHaveText('')

    await page.getByTestId('mini-player-next').tap()

    const error = page.getByTestId('mini-player-error')
    await expect(error).toHaveText(message)
    await expect(error).toHaveCSS('text-overflow', 'ellipsis')
    const { full, shown } = await textWidths(page, 'mini-player-error')
    expect(full).toBeGreaterThan(shown)
    expect(shown).toBeGreaterThan(100)
    await expect(alert).toHaveText(message)
    expect(await barHeight(page)).toBe(MAX_BAR_HEIGHT_PX)
    await expectNoInnerHorizontalOverflow(page, 'mini player with a long error')
  })

  test('an error carried over to Now Playing expires there', async ({ page }) => {
    await setupApiMocks(page, longGermanTrack)
    await failPlaybackAction(page, 'pause', 'unreachable')
    await page.goto('/library')
    await page.getByTestId('mini-player-playpause').tap()
    await page.getByTestId('mini-player-error').tap()

    await expect(page).toHaveURL(/\/now-playing$/)
    const banner = page.getByTestId('playback-error')
    await expect(banner).toBeVisible()
    await expect(banner).toHaveCount(0, { timeout: 7000 })
  })
})
