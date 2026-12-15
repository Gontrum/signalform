/**
 * Journey 3: Album Detail → Play Album
 *
 * Scenarios:
 * - Local album: Search → click album card → AlbumDetailView → Play Album
 *   → asserts POST /api/playback/play-album
 * - Tidal album: Search → click play-track-list button
 *   → asserts POST /api/playback/play-tidal-search-album
 * - Track tap on the album page → asserts POST /api/queue/insert-and-play
 */
import { test, expect } from '@playwright/test'
import { setupApiMocks, captureRequest } from '../helpers/mockApi.ts'
import {
  localAlbumSearchResponse,
  tidalAlbumSearchResponse,
  albumDetailResponse,
  localAlbumSearchResult,
  tidalAlbumSearchResult,
} from '../helpers/fixtures.ts'

test('Journey 3a: click local album in search → navigate to AlbumDetailView → Play Album → POST /api/playback/play-album', async ({
  page,
}) => {
  await setupApiMocks(page, {
    search: localAlbumSearchResponse,
    albumDetail: albumDetailResponse,
  })

  await page.goto('/')
  const searchInput = page.getByTestId('search-input')
  await searchInput.fill('local album')
  await searchInput.press('Enter')

  await expect(page.getByTestId('full-results-list')).toBeVisible({
    timeout: 5000,
  })
  await expect(page.getByTestId(`album-result-item-${localAlbumSearchResult.id}`)).toBeVisible()

  await page.getByTestId(`album-result-item-${localAlbumSearchResult.id}`).click()

  await expect(page.getByTestId('album-detail-view')).toBeVisible({
    timeout: 5000,
  })
  await expect(page.getByTestId('play-album-button')).toBeVisible({
    timeout: 5000,
  })

  const playAlbumRequestPromise = captureRequest(page, '/api/playback/play-album')
  await page.getByTestId('play-album-button').click()

  const request = await playAlbumRequestPromise
  const body = request.postDataJSON() as { albumId?: string }
  expect(body.albumId).toBe(localAlbumSearchResult.albumId)
})

test('Journey 3b: click Tidal album play button in search → POST /api/playback/play-tidal-search-album', async ({
  page,
}) => {
  await setupApiMocks(page, { search: tidalAlbumSearchResponse })

  await page.goto('/')
  const searchInput = page.getByTestId('search-input')
  await searchInput.fill('tidal album')
  await searchInput.press('Enter')

  await expect(page.getByTestId('full-results-list')).toBeVisible({
    timeout: 5000,
  })
  await expect(page.getByTestId(`album-result-item-${tidalAlbumSearchResult.id}`)).toBeVisible()

  const playTidalRequestPromise = captureRequest(page, '/api/playback/play-tidal-search-album')
  // The id suffix is not optional here: AlbumActionButtons renders the button as
  // play-album-button-{id}, unlike the bare play-album-button in AlbumDetailView.
  await page.getByTestId(`play-album-button-${tidalAlbumSearchResult.id}`).click()

  const request = await playTidalRequestPromise
  const body = request.postDataJSON() as {
    albumTitle?: string
    artist?: string
    trackUrls?: string[]
  }
  expect(body.albumTitle).toBe(tidalAlbumSearchResult.title)
  expect(body.artist).toBe(tidalAlbumSearchResult.artist)
  expect(body.trackUrls).toEqual(tidalAlbumSearchResult.trackUrls)
})

const fourTracks = [1, 2, 3, 4].map((trackNumber) => ({
  id: String(trackNumber),
  trackNumber,
  title: `Track ${String(trackNumber)}`,
  artist: 'Local Artist',
  duration: 200 + trackNumber,
  url: `file:///music/track${String(trackNumber)}.flac`,
}))

test('Journey 3c: tap on the second track → inserts tracks 2 to 4, pending until done, next tap pauses', async ({
  page,
}) => {
  await setupApiMocks(page, { albumDetail: { ...albumDetailResponse, tracks: fourTracks } })
  let release = (): void => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/queue/insert-and-play', async (route) => {
    await held
    await route.fulfill({ status: 204 })
  })
  const insertFromSecond = {
    path: '/api/queue/insert-and-play',
    body: { trackUrls: fourTracks.slice(1).map(({ url }) => url) },
  }

  await page.goto('/album/42')
  const rows = page.getByTestId('track-row-play')
  await expect(rows).toHaveCount(4)
  const posts: { readonly path: string; readonly body: unknown }[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (request.method() === 'POST' && path.startsWith('/api/')) {
      posts.push({ path, body: request.postDataJSON() })
    }
  })
  const second = rows.nth(1)

  await second.click()
  await expect(second).toHaveAttribute('aria-busy', 'true')
  await expect(page.getByTestId('track-row-pending')).toHaveCount(1)
  await second.click()
  await page.waitForTimeout(300)
  expect(posts).toEqual([insertFromSecond])

  release()
  await expect(second).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('track-row-pending')).toHaveCount(0)
  await expect(page.locator('[data-testid="track-row-play"][aria-current]')).toHaveCount(1)

  await second.click()
  await expect
    .poll(() => posts.map(({ path }) => path))
    .toEqual(['/api/queue/insert-and-play', '/api/playback/pause'])
  await expect(second.getByTestId('track-row-action')).toHaveText('Play')
})
