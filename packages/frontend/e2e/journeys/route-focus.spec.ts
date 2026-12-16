/**
 * Journey: a pushed screen moves focus to its title (docs/mobile-pwa.md rule 8)
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  albumDetailResponse,
  artistByNameResponse,
  artistEnrichmentResponse,
  artistTopTracksResponse,
  libraryAlbumsResponse,
  playingStatusResponse,
  similarArtistsResponse,
} from '../helpers/fixtures.ts'

const VIEWPORTS = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'desktop', width: 1280, height: 800 },
] as const

const titleOf = (page: Page, view: string): Locator =>
  page.getByTestId(view).getByTestId('page-header').locator('h1')

const expectFocusedWithoutRing = async (title: Locator): Promise<void> => {
  await expect(title).toBeFocused()
  await expect(title).toHaveCSS('outline-style', 'none')
  await expect(title).toHaveCSS('box-shadow', 'none')
}

// Pressing a key on a control may scroll the screen being left; that is not the subject here.
const recordContentScroll = async (
  page: Page,
  leavingView: string,
): Promise<() => Promise<readonly string[]>> => {
  const recorder = await page.getByTestId('app-content').evaluateHandle((content, leaving) => {
    const offsets: string[] = []
    content.addEventListener(
      'scroll',
      ({ target }) => {
        if (!(target instanceof HTMLElement) || target.dataset['testid'] === leaving) {
          return
        }
        if (target.scrollLeft !== 0 || target.scrollTop !== 0) {
          offsets.push(
            `${target.dataset['testid'] ?? target.className}: ${String(target.scrollLeft)}/${String(target.scrollTop)}`,
          )
        }
      },
      { capture: true },
    )
    return offsets
  }, leavingView)
  return async () => await recorder.evaluate((offsets) => [...offsets])
}

const openAlbumFromLibrary = async (page: Page): Promise<void> => {
  await page
    .getByTestId('album-card')
    .filter({ hasText: libraryAlbumsResponse.albums[0]!.title })
    .getByTestId('album-navigate-button')
    .press('Enter')
  await expect(page.getByTestId('album-detail-content')).toBeVisible()
  await expect(page.getByTestId('library-view')).toHaveCount(0)
}

for (const { name, width, height } of VIEWPORTS) {
  test.describe(`Focus on route change (${name} ${String(width)}px)`, () => {
    test.use({ viewport: { width, height } })

    test.beforeEach(async ({ page }) => {
      await setupApiMocks(page, {
        albumDetail: albumDetailResponse,
        artistByName: artistByNameResponse,
        artistTopTracks: artistTopTracksResponse,
        artistEnrichment: artistEnrichmentResponse,
        similarArtists: similarArtistsResponse,
      })
      await page.goto('/library')
      await expect(page.getByTestId('album-card').first()).toBeVisible()
    })

    test('an album opened from the library focuses its title, Tab goes on to the artist', async ({
      page,
    }) => {
      const scrolledTo = await recordContentScroll(page, 'library-view')
      await openAlbumFromLibrary(page)

      const title = titleOf(page, 'album-detail-view')
      await expectFocusedWithoutRing(title)
      await expect(title).toHaveText(albumDetailResponse.title)
      expect(await scrolledTo()).toEqual([])

      await page.keyboard.press('Tab')
      await expect(page.getByTestId('artist-link-button')).toBeFocused()
    })

    test('an artist opened from an album focuses the title, Tab goes on to the radio', async ({
      page,
    }) => {
      await openAlbumFromLibrary(page)
      const scrolledTo = await recordContentScroll(page, 'album-detail-view')
      await page.getByTestId('artist-link-button').press('Enter')
      await expect(page.getByTestId('artist-radio-button')).toBeVisible()
      await expect(page.getByTestId('album-detail-view')).toHaveCount(0)

      const title = titleOf(page, 'unified-artist-view')
      await expectFocusedWithoutRing(title)
      await expect(title).toHaveText(albumDetailResponse.artist)
      expect(await scrolledTo()).toEqual([])

      await page.keyboard.press('Tab')
      await expect(page.getByTestId('artist-radio-button')).toBeFocused()
    })

    test('a similar artist focuses the new title at the top of the screen', async ({ page }) => {
      await openAlbumFromLibrary(page)
      await page.getByTestId('artist-link-button').press('Enter')
      const similar = page.getByTestId('similar-artist-card').first()
      await similar.press('Enter')

      const title = titleOf(page, 'unified-artist-view')
      await expect(title).toHaveText(similarArtistsResponse[0]!.name)
      await expectFocusedWithoutRing(title)
      await expect(page.getByTestId('artist-radio-button')).toBeVisible()
      expect(
        await page.getByTestId('unified-artist-view').evaluate(({ scrollTop }) => scrollTop),
      ).toBe(0)

      await page.keyboard.press('Tab')
      await expect(page.getByTestId('artist-radio-button')).toBeFocused()
    })
  })
}

test.describe('Focus on opening Now Playing (phone 375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('the mini player hands focus to the title, Tab goes on to the artist', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatusResponse })
    await page.goto('/library')
    await page.getByTestId('mini-player').press('Enter')
    await expect(page.getByTestId('library-view')).toHaveCount(0)

    const title = titleOf(page, 'now-playing-view')
    await expectFocusedWithoutRing(title)
    await expect(title).toHaveText('Now Playing')

    await page.keyboard.press('Tab')
    await expect(page.getByTestId('track-artist')).toBeFocused()
  })
})
