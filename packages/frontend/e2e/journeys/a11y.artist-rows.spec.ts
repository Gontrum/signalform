import { test, expect } from '@playwright/test'
import { analyzeA11y, breakpoints, playingStatusWithProgressResponse } from '../helpers/a11y.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { artistByNameResponse, artistTopTracksResponse, localTrack } from '../helpers/fixtures.ts'

for (const breakpoint of breakpoints) {
  test.describe(`a11y of the artist top tracks — ${breakpoint.name}`, () => {
    test.use({ viewport: { width: breakpoint.width, height: breakpoint.height } })

    for (const status of ['playing', 'paused'] as const) {
      test(`the artist page with the ${status} top track marked has no violations`, async ({
        page,
      }) => {
        // axe skips single-character text, so the ranks need two digits.
        const tracks = artistTopTracksResponse.tracks.map((track) => ({
          ...track,
          rank: track.rank + 10,
        }))
        await setupApiMocks(page, {
          artistByName: artistByNameResponse,
          artistTopTracks: { ...artistTopTracksResponse, tracks },
          playbackStatus: {
            ...playingStatusWithProgressResponse,
            status,
            currentTrack: { ...localTrack, id: '4711', url: tracks[0]?.url, duration: 240 },
          },
        })
        await page.goto('/artist/unified?name=Mara+Voss')
        const list = page.getByTestId('top-tracks-list')
        await expect(list.getByRole('listitem')).toHaveCount(2)
        await expect(page.getByTestId('track-row-play').first()).toHaveAttribute(
          'aria-current',
          'true',
        )
        await list.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await page.waitForTimeout(300)

        const results = await analyzeA11y(page)

        expect(results.violations).toEqual([])
      })
    }
  })
}
