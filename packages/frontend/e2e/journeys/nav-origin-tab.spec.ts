/**
 * Journey: a pushed screen keeps the tab it was opened from
 */
import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { albumDetailResponse, libraryAlbumsResponse } from '../helpers/fixtures.ts'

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
  queuePreview: [],
}

const expectActive = async (page: Page, testId: string): Promise<void> => {
  await expect(page.getByTestId(testId)).toHaveAttribute('aria-current', 'page')
}

const expectInactive = async (page: Page, testId: string): Promise<void> => {
  await expect(page.getByTestId(testId)).toBeVisible()
  await expect(page.getByTestId(testId)).not.toHaveAttribute('aria-current')
}

const openAlbumFromLibrary = async (page: Page): Promise<void> => {
  await page.goto('/library')
  await page
    .getByTestId('album-card')
    .filter({ hasText: libraryAlbumsResponse.albums[0]!.title })
    .click()
  await expect(page.getByTestId('album-detail-view')).toBeVisible()
  await expect(page.getByTestId('library-view')).toHaveCount(0)
}

test.describe('Origin tab on phone (375px)', () => {
  test.use({ viewport: PHONE })

  test('an album opened from the library keeps the library tab', async ({ page }) => {
    await setupApiMocks(page, { albumDetail: albumDetailResponse })
    await openAlbumFromLibrary(page)

    await expectActive(page, 'bottom-nav-library')
    await expectInactive(page, 'bottom-nav-search')
  })

  test('the playlists screen opened from the library keeps the library tab', async ({ page }) => {
    await setupApiMocks(page)
    await page.goto('/library')
    await page.getByTestId('library-playlists-link').click()
    await expect(page.getByTestId('playlists-view')).toBeVisible()
    await expect(page.getByTestId('library-view')).toHaveCount(0)

    await expectActive(page, 'bottom-nav-library')
    await expectInactive(page, 'bottom-nav-queue')
    await expectInactive(page, 'bottom-nav-search')
  })

  test('the playlists screen opened from the queue keeps the queue tab', async ({ page }) => {
    await setupApiMocks(page)
    await page.goto('/queue')
    await page.getByTestId('queue-menu').click()
    await page.getByTestId('playlists-toggle').click()
    await expect(page.getByTestId('playlists-view')).toBeVisible()
    await expect(page.getByTestId('queue-view')).toHaveCount(0)

    await expectActive(page, 'bottom-nav-queue')
    await expectInactive(page, 'bottom-nav-search')
  })

  test('an artist opened through now playing keeps the library tab', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatusResponse })
    await page.goto('/library')
    await expect(page.getByTestId('library-view')).toBeVisible()

    await page.getByTestId('mini-player').click()
    await expect(page).toHaveURL(/\/now-playing$/)
    await expect(page.getByTestId('library-view')).toHaveCount(0)
    await expect(page.getByTestId('bottom-nav')).toHaveCount(0)

    await page.getByTestId('now-playing-panel').getByTestId('track-artist').click()
    await expect(page.getByTestId('unified-artist-view')).toBeVisible()
    await expect(page.getByTestId('now-playing-panel')).toHaveCount(0)

    await expectActive(page, 'bottom-nav-library')
    await expectInactive(page, 'bottom-nav-search')
  })

  test('an album opened directly falls back to the search tab', async ({ page }) => {
    await setupApiMocks(page, { albumDetail: albumDetailResponse })
    await page.goto('/album/42')
    await expect(page.getByTestId('album-detail-view')).toBeVisible()

    await expectActive(page, 'bottom-nav-search')
    await expectInactive(page, 'bottom-nav-library')
  })
})

test.describe('Origin tab on desktop (1280px)', () => {
  test.use({ viewport: DESKTOP })

  test('the library tab survives the switch to the phone nav bar', async ({ page }) => {
    await setupApiMocks(page, { albumDetail: albumDetailResponse })
    await openAlbumFromLibrary(page)

    await expectActive(page, 'nav-library')
    await expectInactive(page, 'nav-search')

    await page.setViewportSize(PHONE)
    await expect(page.getByTestId('main-nav')).toHaveCount(0)

    await expectActive(page, 'bottom-nav-library')
    await expectInactive(page, 'bottom-nav-search')
  })
})
