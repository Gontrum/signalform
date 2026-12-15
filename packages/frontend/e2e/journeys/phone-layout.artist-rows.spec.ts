import { test, expect } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  artistByNameResponse,
  artistTopTracksResponse,
  playingStatusResponse,
} from '../helpers/fixtures.ts'

const LONG_WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'

test.describe('Artist top track rows on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const language of ['en', 'de'] as const) {
    test(`a long unbroken name never widens the ${language} artist page`, async ({ page }) => {
      const tracks = artistTopTracksResponse.tracks
        .slice(0, 1)
        .map((track) => ({ ...track, title: LONG_WORD, album: LONG_WORD, rank: 15 }))
      await setupApiMocks(page, {
        artistByName: artistByNameResponse,
        artistTopTracks: { ...artistTopTracksResponse, tracks },
        config: { language },
        playbackStatus: playingStatusResponse,
      })
      await page.goto('/artist/unified?name=Mara+Voss')
      const row = page.getByTestId('track-row')
      await expect(row).toHaveCount(1)
      await expect(page.getByTestId('top-tracks-add-all-button')).toHaveText(
        language === 'de' ? 'Alle zur Warteschlange' : 'Add all to queue',
      )

      const { scrollWidth, clientWidth } = await page
        .getByTestId('unified-artist-view')
        .evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }))
      expect(scrollWidth).toBe(clientWidth)

      for (const testid of ['track-row-title', 'track-row-subline']) {
        const text = await row
          .getByTestId(testid)
          .evaluate((el) => ({ full: el.scrollWidth, shown: el.clientWidth }))
        expect(text.full, testid).toBeGreaterThan(text.shown)
        expect(text.shown, testid).toBeGreaterThan(200)
      }

      const rowBox = await row.boundingBox()
      for (const testid of ['track-row-number', 'track-row-add-to-queue']) {
        const box = await row.getByTestId(testid).boundingBox()
        expect(box, testid).not.toBeNull()
        expect(box?.x ?? 0, testid).toBeGreaterThanOrEqual(rowBox?.x ?? 0)
        expect((box?.x ?? 0) + (box?.width ?? 0), testid).toBeLessThanOrEqual(
          (rowBox?.x ?? 0) + (rowBox?.width ?? 0),
        )
      }
    })
  }
})
