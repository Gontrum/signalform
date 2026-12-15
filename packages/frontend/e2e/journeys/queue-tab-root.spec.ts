/**
 * Journey: the queue is a top-level tab, so it carries no back arrow
 */
import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'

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

    await expectQueueWithoutBackArrow(page)
  })
})
