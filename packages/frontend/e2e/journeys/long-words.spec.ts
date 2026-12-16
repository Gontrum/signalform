/**
 * Journey: long words wrap inside the page instead of running past its edges
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  LONG_WORD,
  albumDetailResponse,
  artistByNameResponse,
  artistEnrichmentResponse,
  artistTopAlbumsResponse,
  artistTopTracksResponse,
  playingStatusResponse,
  radioQueueResponse,
} from '../helpers/fixtures.ts'
import { settledBox } from '../helpers/loadingPlaceholders.ts'
import { setupApiMocks, type ApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow } from '../helpers/phoneLayout.ts'

const ARTIST_PATH = `/artist/unified?name=${LONG_WORD}`

const HERO_IMAGE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>')}`

const albumEnrichment = {
  name: 'Local Search Album',
  listeners: 842190,
  playcount: 41382004,
  tags: ['synthpop', 'electronic'],
  wiki: 'A short text about the album.',
}

const longArtistMocks: ApiMocks = {
  artistByName: artistByNameResponse,
  artistTopTracks: artistTopTracksResponse,
  artistTopAlbums: artistTopAlbumsResponse,
  artistEnrichment: {
    ...artistEnrichmentResponse,
    name: LONG_WORD,
    bio: LONG_WORD,
    tags: [LONG_WORD, 'synthpop'],
  },
}

const open = async (page: Page, path: string, mocks: ApiMocks): Promise<void> => {
  await setupApiMocks(page, {
    config: { language: 'de' },
    playbackStatus: playingStatusResponse,
    queue: radioQueueResponse,
    ...mocks,
  })
  await page.goto(path)
}

const openAlbum = async (page: Page, word?: string): Promise<Locator> => {
  const { title, artist } = word === undefined ? albumDetailResponse : { title: word, artist: word }
  const { wiki, tags } = word === undefined ? albumEnrichment : { wiki: word, tags: [word] }
  await open(page, '/album/42', {
    albumDetail: { ...albumDetailResponse, title, artist },
    albumEnrichment: { ...albumEnrichment, wiki, tags },
  })
  const pane = page.getByTestId('album-detail-view')
  await expect(pane.getByTestId('album-title')).toHaveText(title)
  await expect(pane.getByTestId('artist-link-button')).toHaveText(artist)
  await expect(pane.getByTestId('enrichment-wiki')).toHaveText(wiki)
  await expect(pane.getByTestId('enrichment-tags').locator('span')).toHaveText(tags)
  await expect(pane.getByTestId('play-album-button')).toHaveText('Album abspielen')
  await expect(pane.getByTestId('add-album-to-queue-button')).toHaveText('Warteschlange')
  return pane
}

const openArtist = async (page: Page, imageUrl: string | null): Promise<Locator> => {
  await open(page, ARTIST_PATH, { ...longArtistMocks, artistImages: { imageUrl } })
  const pane = page.getByTestId('unified-artist-view')
  await expect(pane.getByTestId('artist-name')).toHaveText(LONG_WORD)
  await expect(pane.getByTestId('enrichment-bio')).toHaveText(LONG_WORD)
  await expect(pane.getByTestId('genre-tag-radio-button').first()).toHaveText(LONG_WORD)
  await expect(pane.getByTestId('track-row').first()).toBeVisible()
  if (imageUrl !== null) {
    await expect(pane.getByTestId('artist-hero')).toHaveAttribute('style', /background-image/)
  }
  return pane
}

const findPastEdges = async (pane: Locator): Promise<readonly string[]> =>
  await pane.evaluate((root) => {
    const { left, right } = root.getBoundingClientRect()
    const isPast = (rect: DOMRect): boolean =>
      rect.width > 0 && (rect.left < left - 0.5 || rect.right > right + 0.5)
    const describe = (what: string, element: Element, rect: DOMRect): string =>
      `${what} ${element.getAttribute('data-testid') ?? element.tagName.toLowerCase()} ` +
      `${String(Math.round(rect.left - left))}..${String(Math.round(rect.right - left))} ` +
      `in ${String(Math.round(right - left))}px`
    const isTruncated = (element: Element | null): boolean =>
      element !== null &&
      root.contains(element) &&
      (getComputedStyle(element).textOverflow === 'ellipsis' || isTruncated(element.parentElement))

    return Array.from(root.querySelectorAll('*'))
      .filter((element) => element.closest('.sr-only') === null)
      .flatMap((element) => {
        const box = element.getBoundingClientRect()
        const boxes = isPast(box) ? [describe('box', element, box)] : []
        if (isTruncated(element)) {
          return boxes
        }
        const texts = Array.from(element.childNodes)
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .flatMap((node) => {
            const range = document.createRange()
            range.selectNodeContents(node)
            return Array.from(range.getClientRects())
          })
          .filter(isPast)
          .map((rect) => describe('text', element, rect))
        return [...boxes, ...texts]
      })
  })

const expectInsidePane = async (page: Page, pane: Locator, where: string): Promise<void> => {
  await settledBox(pane)
  expect(await findPastEdges(pane), where).toEqual([])
  await expectNoInnerHorizontalOverflow(page, where)
}

for (const { width, height, coverSize } of [
  { width: 375, height: 812, coverSize: 200 },
  { width: 768, height: 1024, coverSize: 200 },
  { width: 1024, height: 768, coverSize: 200 },
  { width: 1280, height: 800, coverSize: 300 },
]) {
  test.describe(`Long words at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } })

    for (const [names, word] of [
      ['short names', undefined],
      ['one long word', LONG_WORD],
    ] as const) {
      test(`album page with ${names}`, async ({ page }) => {
        const pane = await openAlbum(page, word)
        await expect(page.getByTestId('right-panel')).toHaveCount(width < 768 ? 0 : 1)

        await expectInsidePane(page, pane, `album with ${names}`)

        const cover = await settledBox(pane.getByTestId('album-cover'))
        const title = await settledBox(pane.getByTestId('album-title'))
        expect([cover.width, cover.height]).toEqual([coverSize, coverSize])
        if (coverSize === 300) {
          expect(title.x).toBeGreaterThanOrEqual(cover.x + cover.width)
          expect(title.y).toBeCloseTo(cover.y, 0)
        } else {
          expect(title.y).toBeGreaterThanOrEqual(cover.y + cover.height)
        }
      })
    }

    for (const [background, imageUrl] of [
      ['without an image', null],
      ['with a hero image', HERO_IMAGE],
    ] as const) {
      test(`artist page ${background}`, async ({ page }) => {
        const pane = await openArtist(page, imageUrl)
        await expectInsidePane(page, pane, `artist ${background}`)
      })
    }

    test('artist page without albums', async ({ page }) => {
      await open(page, ARTIST_PATH, { artistByName: { localAlbums: [], tidalAlbums: [] } })
      const pane = page.getByTestId('unified-artist-view')
      await expect(pane.getByTestId('no-albums-message')).toHaveText(
        `Keine Alben für ${LONG_WORD} gefunden`,
      )
      await expectInsidePane(page, pane, 'artist without albums')
    })

    test('artist page with an error', async ({ page }) => {
      await setupApiMocks(page, { config: { language: 'de' } })
      await page.route(
        (url: URL) => url.pathname === '/api/artist/by-name',
        (route) => route.fulfill({ status: 503, json: { message: LONG_WORD } }),
      )
      await page.goto(ARTIST_PATH)
      const pane = page.getByTestId('unified-artist-view')
      await expect(pane.getByTestId('error-state')).toHaveText(LONG_WORD)
      await expectInsidePane(page, pane, 'artist with an error')
    })

    for (const { status, testId } of [
      { status: 404, testId: 'error-not-found' },
      { status: 503, testId: 'error-server' },
    ]) {
      test(`album page with a ${String(status)} error`, async ({ page }) => {
        await setupApiMocks(page, { config: { language: 'de' } })
        await page.route(
          (url: URL) => url.pathname === '/api/album/42',
          (route) => route.fulfill({ status, json: { message: LONG_WORD } }),
        )
        await page.goto('/album/42')
        const pane = page.getByTestId('album-detail-view')
        await expect(pane.getByTestId(testId).locator('p').last()).toHaveText(LONG_WORD)
        await expectInsidePane(page, pane, `album with a ${String(status)} error`)
      })
    }
  })
}
