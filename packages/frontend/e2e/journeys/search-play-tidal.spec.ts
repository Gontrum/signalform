/**
 * Journey 2: Search → Play Tidal Track
 *
 * Asserts that playing a Tidal track from search results calls
 * POST /api/queue/insert-and-play with a tidal:// URL.
 */
import { test, expect } from '@playwright/test'
import { setupApiMocks, captureRequest } from '../helpers/mockApi.ts'
import { tidalTrackSearchResponse, tidalTrack } from '../helpers/fixtures.ts'

test('Journey 2: search for a Tidal track and tap its row → POST /api/queue/insert-and-play with tidal:// URL', async ({
  page,
}) => {
  await setupApiMocks(page, { search: tidalTrackSearchResponse })

  await page.goto('/')

  const searchInput = page.getByTestId('search-input')
  await searchInput.fill('tidal test')

  const playRequestPromise = captureRequest(page, '/api/queue/insert-and-play')
  await searchInput.press('Enter')

  await expect(page.getByTestId('full-results-list')).toBeVisible({
    timeout: 5000,
  })
  await expect(page.getByTestId(`result-item-${tidalTrack.id}`)).toBeVisible()

  await page.getByTestId(`result-item-${tidalTrack.id}`).getByTestId('track-row-play').click()

  const request = await playRequestPromise
  expect(tidalTrack.url).toContain('tidal://')
  expect(request.postDataJSON()).toEqual({ trackUrls: [tidalTrack.url] })
})
