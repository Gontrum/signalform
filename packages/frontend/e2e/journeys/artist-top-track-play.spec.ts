/**
 * Journey: tap a top track on the artist page → POST /api/queue/insert-and-play
 * with that track alone
 */
import { test, expect } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { artistByNameResponse, artistTopTracksResponse } from '../helpers/fixtures.ts'

const topTracks = [1, 2, 3].map((rank) => ({
  ...artistTopTracksResponse.tracks[0],
  id: `top-${String(rank)}`,
  title: `Hit ${String(rank)}`,
  url: `file:///music/hit${String(rank)}.flac`,
  rank,
}))

test('a tap on the second top track inserts it alone, is pending until done, and the next tap pauses', async ({
  page,
}) => {
  await setupApiMocks(page, {
    artistByName: artistByNameResponse,
    artistTopTracks: { ...artistTopTracksResponse, tracks: topTracks },
  })
  let release = (): void => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/queue/insert-and-play', async (route) => {
    await held
    await route.fulfill({ status: 204 })
  })

  await page.goto('/artist/unified?name=Mara+Voss')
  const rows = page.getByTestId('track-row-play')
  await expect(rows).toHaveCount(3)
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
  expect(posts).toEqual([
    { path: '/api/queue/insert-and-play', body: { trackUrls: ['file:///music/hit2.flac'] } },
  ])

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
