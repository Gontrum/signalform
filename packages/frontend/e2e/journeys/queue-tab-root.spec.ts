/**
 * Journey: the queue is a top-level tab, so it carries no back arrow
 */
import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { singleTrackQueueResponse } from '../helpers/fixtures.ts'

const PHONE = { width: 375, height: 812 }
const DESKTOP = { width: 1280, height: 800 }

const playingStatusResponse = {
  status: 'playing',
  currentTime: 42,
  trackDuration: 380,
  volume: 70,
  currentTrack: {
    id: 'track-money-1',
    title: 'Money',
    artist: 'Pink Floyd',
    album: 'Dark Side of the Moon',
    url: 'file:///music/pink-floyd/money.flac',
    source: 'local',
    duration: 380,
  },
  queuePreview: [{ id: 'track-time-1', title: 'Time', artist: 'Pink Floyd' }],
}

const expectQueueWithoutBackArrow = async (page: Page): Promise<void> => {
  const queueView = page.getByTestId('queue-view')
  await expect(queueView.getByTestId('page-header')).toBeVisible()
  await expect(queueView.getByTestId('page-header-back')).toHaveCount(0)
}

const openNowPlayingFromMiniPlayer = async (page: Page, outgoingView: string): Promise<void> => {
  await page.getByTestId('mini-player').click()
  await expect(page).toHaveURL(/\/now-playing$/)
  await expect(page.getByTestId('now-playing-panel')).toBeVisible()
  await expect(page.getByTestId(outgoingView)).toHaveCount(0)
}

test.describe('Queue tab root on phone (375px)', () => {
  test.use({ viewport: PHONE })

  test('the queue shows no back arrow', async ({ page }) => {
    await setupApiMocks(page)
    await page.goto('/queue')

    await expectQueueWithoutBackArrow(page)
  })

  test('the queue opened from now playing is no dead end', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatusResponse })
    await page.goto('/library')
    await expect(page.getByTestId('library-view')).toBeVisible()
    await openNowPlayingFromMiniPlayer(page, 'library-view')

    await expect(page.getByTestId('queue-preview-item')).toHaveText(/Time/)
    await page.getByTestId('view-full-queue').click()
    await expect(page).toHaveURL(/\/queue$/)
    await expect(page.getByTestId('now-playing-panel')).toHaveCount(0)

    await expectQueueWithoutBackArrow(page)
    await expect(page.getByTestId('bottom-nav-queue')).toHaveAttribute('aria-current', 'page')

    await openNowPlayingFromMiniPlayer(page, 'queue-view')
  })
})

test.describe('Queue tab root on desktop (1280px)', () => {
  test.use({ viewport: DESKTOP })

  test('the queue shows no back arrow', async ({ page }) => {
    await setupApiMocks(page)
    await page.goto('/queue')

    const queueView = page.getByTestId('queue-view')
    await expect(
      queueView.getByRole('heading', { level: 1, name: 'Queue', exact: true }),
    ).toHaveCount(1)
    await expect(queueView.getByTestId('page-header')).toHaveCount(0)
    await expect(queueView.getByTestId('page-header-back')).toHaveCount(0)
  })

  test('the radio toggle in the list header switches radio mode on', async ({ page }) => {
    await setupApiMocks(page)
    await page.route('**/api/queue/radio-mode', async (route) => {
      await route.fulfill({ json: { ...singleTrackQueueResponse, radioModeActive: true } })
    })
    await page.goto('/queue')

    const toggle = page.getByTestId('queue-list-header').getByTestId('radio-mode-toggle')
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')

    const radioRequest = page.waitForRequest('**/api/queue/radio-mode')
    await toggle.click()

    expect((await radioRequest).postDataJSON()).toEqual({ enabled: true })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
  })

  test('the menu in the list header opens above the list and its items take clicks', async ({
    page,
  }) => {
    await setupApiMocks(page)
    await page.goto('/queue')
    await expect(page.getByTestId('queue-track')).toHaveCount(1)

    const trigger = page.getByTestId('queue-list-header').getByTestId('queue-menu')
    await expect(trigger).toBeVisible()
    await trigger.click()

    const panel = page.getByTestId('queue-menu-panel')
    await expect(panel.getByTestId('playlists-toggle')).toBeVisible()
    await expect(panel.getByTestId('queue-clear-button')).toBeVisible()
    await panel.getByTestId('queue-select-mode-toggle').click()

    await expect(panel).toHaveCount(0)
    await expect(page.getByTestId('queue-select-action-bar')).toBeVisible()
  })
})
