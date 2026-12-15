import { test, expect } from '@playwright/test'
import { analyzeA11y, breakpoints, playingStatusWithProgressResponse } from '../helpers/a11y.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { albumDetailResponse, localTrack } from '../helpers/fixtures.ts'

for (const breakpoint of breakpoints) {
  test.describe(`a11y of the album track rows — ${breakpoint.name}`, () => {
    test.use({ viewport: { width: breakpoint.width, height: breakpoint.height } })

    for (const status of ['playing', 'paused'] as const) {
      test(`the album page with the ${status} track marked has no violations`, async ({ page }) => {
        // axe skips single-character text, so the track numbers need two digits.
        const tracks = albumDetailResponse.tracks.map((track) => ({
          ...track,
          trackNumber: track.trackNumber + 10,
          audioQuality: { format: 'FLAC', bitrate: 1411000, sampleRate: 44100, lossless: true },
        }))
        await setupApiMocks(page, {
          albumDetail: { ...albumDetailResponse, tracks },
          playbackStatus: {
            ...playingStatusWithProgressResponse,
            status,
            currentTrack: { ...localTrack, id: '4711', url: tracks[0]?.url, duration: 240 },
          },
        })
        await page.goto('/album/42')
        const list = page.getByTestId('tracklist')
        await expect(list.getByRole('listitem')).toHaveCount(2)
        await expect(page.getByTestId('track-row-play').first()).toHaveAttribute(
          'aria-current',
          'true',
        )
        await list.evaluate((el) => el.scrollIntoView({ block: 'end' }))
        await page.waitForTimeout(300)

        const results = await analyzeA11y(page)

        expect(results.violations).toEqual([])
      })
    }
  })
}
