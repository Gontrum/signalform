/**
 * Journey: Now Playing Panel (H.2)
 *
 * Tests that the Now Playing Panel correctly displays track information
 * and responds to playback state changes.
 *
 * Strategy:
 * - Mock GET /api/playback/status to return a "playing" state with a known track.
 * - The store fetches this on mount via fetchCurrentStatus().
 * - Assert that the panel renders the correct track metadata.
 *
 * Note: We cannot simulate live WebSocket events in E2E (socket.io is aborted by
 * setupApiMocks). Instead, we use the HTTP status mock which the store fetches on
 * initialization — this covers the same rendering path that WebSocket events trigger.
 */
import { test, expect, type Page } from '@playwright/test'
import { captureRequest, setupApiMocks } from '../helpers/mockApi.ts'

const playingTrack = {
  id: 'track-money-1',
  title: 'Money',
  artist: 'Pink Floyd',
  album: 'Dark Side of the Moon',
  url: 'file:///music/pink-floyd/money.flac',
  source: 'local',
  duration: 380,
}

const playingStatusResponse = {
  status: 'playing',
  currentTime: 42,
  trackDuration: 380,
  volume: 70,
  currentTrack: playingTrack,
  queuePreview: [],
}

const pausedStatusResponse = {
  ...playingStatusResponse,
  status: 'paused',
}

const stoppedStatusResponse = {
  status: 'stopped',
  currentTime: 0,
  trackDuration: 0,
  volume: 70,
  currentTrack: null,
  queuePreview: [],
}

const expectPlaybackState = async (
  page: Page,
  { action, status }: { readonly action: 'Play' | 'Pause'; readonly status: string },
): Promise<void> => {
  await expect(page.getByTestId('play-pause-button')).toHaveAccessibleName(action)
  await expect(page.getByTestId('playback-controls').getByRole('status')).toHaveText(status)
}

test('Journey H.2a: Now Playing Panel shows track title, artist, and album when playing', async ({
  page,
}) => {
  await setupApiMocks(page, { playbackStatus: playingStatusResponse })
  await page.goto('/')

  // Now Playing panel must be visible
  const panel = page.getByTestId('now-playing-panel')
  await expect(panel).toBeVisible({ timeout: 5000 })

  // Track metadata must be rendered correctly
  await expect(page.getByTestId('track-title')).toHaveText('Money')
  await expect(page.getByTestId('track-artist')).toContainText('Pink Floyd')
  await expect(page.getByTestId('track-album')).toContainText('Dark Side of the Moon')
})

test('Journey H.2b: Now Playing Panel offers Pause and announces playing when status is playing', async ({
  page,
}) => {
  await setupApiMocks(page, { playbackStatus: playingStatusResponse })
  await page.goto('/')

  await expect(page.getByTestId('now-playing-panel')).toBeVisible({ timeout: 5000 })

  await expectPlaybackState(page, { action: 'Pause', status: 'Now Playing' })
})

test('Journey H.2c: Now Playing Panel offers Play and announces paused when status is paused', async ({
  page,
}) => {
  await setupApiMocks(page, { playbackStatus: pausedStatusResponse })
  await page.goto('/')

  await expect(page.getByTestId('now-playing-panel')).toBeVisible({ timeout: 5000 })

  await expectPlaybackState(page, { action: 'Play', status: 'Paused' })
})

test('Journey H.2d: Now Playing Panel shows track title when status transitions from playing to paused via Pinia injection', async ({
  page,
}) => {
  // Start with playing state
  await setupApiMocks(page, { playbackStatus: playingStatusResponse })
  await page.goto('/')

  await expect(page.getByTestId('track-title')).toHaveText('Money', { timeout: 5000 })

  // Inject paused state directly into Pinia store (simulates WebSocket statusChanged event)
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const app = (document.querySelector('#app') as any)?.__vue_app__
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pinia = app?.config?.globalProperties?.$pinia as any
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const playbackStore = pinia?._s?.get('playback') as any
    if (playbackStore) {
      playbackStore.isPaused = true
      playbackStore.isPlaying = false
    }
  })

  // Track title must still be shown — only playback state changed
  await expect(page.getByTestId('track-title')).toHaveText('Money')

  await expectPlaybackState(page, { action: 'Play', status: 'Paused' })
})

test('Journey H.2e: Now Playing Panel is still rendered when status is stopped (no current track)', async ({
  page,
}) => {
  await setupApiMocks(page, { playbackStatus: stoppedStatusResponse })
  await page.goto('/')

  // Panel still renders even with no active track
  const panel = page.getByTestId('now-playing-panel')
  await expect(panel).toBeVisible({ timeout: 5000 })

  // Track-specific elements should not be present
  await expect(page.getByTestId('track-title')).not.toBeVisible()
})

const MIN_SLIDER_PX = 80

const openAtFullVolume = async (page: Page): Promise<void> => {
  await setupApiMocks(page, {
    config: { language: 'de' },
    playbackStatus: playingStatusResponse,
  })
  await page.route(
    (url: URL) => url.pathname === '/api/playback/volume',
    async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: { level: 100 } })
        return
      }
      await route.fallback()
    },
  )
  await page.goto('/')
  await expect(page.locator('.volume-display')).toHaveText('100%')
}

for (const { width, height } of [
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
]) {
  test.describe(`Volume control at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } })

    test('keeps mute button, slider and percentage inside its padding', async ({ page }) => {
      await openAtFullVolume(page)

      const edges = await page.locator('.volume-control').evaluate((control) => {
        const { left, right } = control.getBoundingClientRect()
        const { paddingLeft, paddingRight } = getComputedStyle(control)
        const text = document.createRange()
        text.selectNodeContents(control.querySelector('.volume-display')!)
        return {
          contentLeft: left + parseFloat(paddingLeft),
          contentRight: right - parseFloat(paddingRight),
          muteLeft: control.querySelector('.mute-button')!.getBoundingClientRect().left,
          sliderWidth: control.querySelector('.volume-slider')!.getBoundingClientRect().width,
          textRight: text.getBoundingClientRect().right,
        }
      })

      expect(edges.muteLeft).toBeGreaterThanOrEqual(edges.contentLeft - 0.5)
      expect(edges.textRight).toBeLessThanOrEqual(edges.contentRight + 0.5)
      expect(edges.sliderWidth).toBeGreaterThanOrEqual(MIN_SLIDER_PX)
    })
  })
}

test.describe('Volume slider on a tablet', () => {
  test.use({ viewport: { width: 768, height: 1024 } })

  test('a click at a quarter of the track sets about a quarter of the volume', async ({ page }) => {
    await openAtFullVolume(page)
    const slider = page.locator('.volume-slider')
    const box = await slider.boundingBox()
    if (box === null) {
      throw new Error('Slider has no box')
    }

    const volumeRequest = captureRequest(page, '/api/playback/volume')
    await slider.click({ position: { x: box.width / 4, y: box.height / 2 } })

    const { level } = (await volumeRequest).postDataJSON() as { readonly level: number }
    expect(level).toBeGreaterThanOrEqual(15)
    expect(level).toBeLessThanOrEqual(30)
    await expect(page.locator('.volume-display')).toHaveText(`${String(level)}%`)
  })
})
