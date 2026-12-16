/**
 * Journey: the library narrowed to one album format (SACD, HDCD …)
 */
import { test, expect, type Page } from '@playwright/test'
import {
  albumDetailResponse,
  listenBrainzConfig,
  longGenresResponse,
  pagedLibraryAlbumsResponse,
  tagAlbumsResponse,
} from '../helpers/fixtures.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  expectNoInnerHorizontalOverflow,
  expectVerticallyReachable,
  findVerticalScrollers,
} from '../helpers/phoneLayout.ts'

const LAST_TAG_CHIP = '[data-testid="tag-chip-mobile-fidelity"]'

const open = async (page: Page, path: string): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    libraryAlbums: pagedLibraryAlbumsResponse,
    libraryGenres: longGenresResponse,
    albumDetail: albumDetailResponse,
    tagAlbums: tagAlbumsResponse,
  })
  await page.goto(path)
  await expect(page.getByTestId('library-search-input')).toHaveAccessibleName(
    'Bibliothek durchsuchen',
  )
}

const countRequests = (page: Page, path: string): { readonly urls: string[] } => {
  const urls: string[] = []
  page.on('request', (request) => {
    const { pathname, search } = new URL(request.url())
    if (pathname === path) {
      urls.push(search)
    }
  })
  return { urls }
}

const expectTagList = async (page: Page): Promise<void> => {
  await expect(page.getByTestId('tag-album-title')).toHaveText(
    tagAlbumsResponse.albums.map((album) => album.title),
  )
  await expect(page.getByTestId('filter-summary-text')).toHaveText('Format: SACD')
  await expect(page.getByTestId('album-grid')).toHaveCount(0)
  await expect(page.getByTestId('view-toggle')).toHaveCount(0)
}

const expectNormalLibrary = async (page: Page): Promise<void> => {
  await expect(page).toHaveURL(/\/library$/)
  await expect(page.getByTestId('album-grid')).toBeVisible()
  await expect(page.getByTestId('tag-albums-grid')).toHaveCount(0)
  await expect(page.getByTestId('filter-summary-text')).toHaveText('Künstler A–Z · Alle Alben')
}

for (const { width, height, container, surface, tab } of [
  {
    width: 375,
    height: 812,
    container: 'bottom-sheet',
    surface: 'sheet',
    tab: 'bottom-nav-library',
  },
  {
    width: 1280,
    height: 800,
    container: 'filter-popover',
    surface: 'popover',
    tab: 'nav-library',
  },
]) {
  test.describe(`Library by format at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } })

    test(`a tag chosen in the ${surface} shows its albums, and reset leads back`, async ({
      page,
    }) => {
      await open(page, '/library')
      await expect(page.getByTestId('album-card').first()).toBeVisible()
      await page.getByTestId('library-view').evaluate((view) => view.scrollTo(0, 40))

      await page.getByTestId('filter-summary').click()
      await expect(page.getByTestId(container)).toBeFocused()
      await expectVerticallyReachable(page, LAST_TAG_CHIP, `format row in the ${surface}`)
      await expectNoInnerHorizontalOverflow(page, `${surface} with the format row`)
      const edges = await Promise.all(
        ['sort-chip-row', 'tag-chip-row'].map(async (testId) => {
          const box = await page.getByTestId(testId).boundingBox()
          return { x: box?.x, width: box?.width }
        }),
      )
      expect(edges[1]).toEqual(edges[0])
      await page.getByTestId('tag-chip-sacd').click()

      await expect(page).toHaveURL(/\/library\?tag=sacd$/)
      await expectTagList(page)
      await expect(page.getByTestId(container)).toBeVisible()
      await expect(page.getByTestId('tag-chip-sacd')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('sort-chip-row')).toHaveCount(0)
      expect(await page.getByTestId('library-view').evaluate((view) => view.scrollTop)).toBe(0)
      await expectNoInnerHorizontalOverflow(page, `${surface} with an active format`)

      await page.keyboard.press('Escape')
      await expect(page.getByTestId(container)).toHaveCount(0)
      expect(
        (await findVerticalScrollers(page)).filter((testId) => testId !== 'right-panel'),
      ).toEqual(['library-view'])
      await expectNoInnerHorizontalOverflow(page, 'tag list')
      await expectVerticallyReachable(page, '[data-testid="tag-albums-load-more"]', 'tag list')

      await page.getByTestId('filter-summary-clear').click()
      await expectNormalLibrary(page)
    })

    test('the last format is scrolled into view when the filters open', async ({ page }) => {
      await open(page, '/library?tag=mobile-fidelity')
      await page.getByTestId('filter-summary').click()

      await expect(page.locator(LAST_TAG_CHIP)).toBeInViewport({ ratio: 0.99 })
    })

    test('a direct link shows the tag list and searches it on Enter only', async ({ page }) => {
      const localAlbums = countRequests(page, '/api/library/albums')
      const tagAlbums = countRequests(page, '/api/tags/discogs/albums')
      await open(page, '/library?tag=sacd&q=nova')
      await expectTagList(page)

      const search = page.getByTestId('library-search-input')
      await expect(search).toHaveValue('nova')
      await expect(search).toHaveAttribute('enterkeyhint', 'search')

      await search.fill('')
      await expect(page).toHaveURL(/\/library\?tag=sacd$/)
      await expect(search).toHaveAttribute('placeholder', 'In SACD suchen')

      await search.pressSequentially('vale')
      await page.waitForTimeout(500)
      expect(tagAlbums.urls).toEqual([
        '?tag=sacd&q=nova&offset=0&limit=12',
        '?tag=sacd&offset=0&limit=12',
      ])

      await search.press('Enter')
      await expect(page).toHaveURL(/\/library\?tag=sacd&q=vale$/)
      await expect
        .poll(() => tagAlbums.urls.slice(2))
        .toEqual(['?tag=sacd&q=vale&offset=0&limit=12'])
      expect(localAlbums.urls).toEqual([])
    })

    test('an album leads back to the same tag and text, the tab to the library', async ({
      page,
    }) => {
      await open(page, '/library?tag=sacd&q=nova')
      await page.getByTestId('tag-album-card').first().click()
      await expect(page.getByTestId('album-detail-view')).toBeVisible()
      await expect(page.getByTestId('library-view')).toHaveCount(0)

      await page.getByTestId('page-header-back').click()
      await expect(page.getByTestId('album-detail-view')).toHaveCount(0)
      await expect(page).toHaveURL(/\/library\?tag=sacd&q=nova$/)
      await expect(page.getByTestId('library-search-input')).toHaveValue('nova')
      await expectTagList(page)

      await page.getByTestId(tab).click()
      await expectNormalLibrary(page)
      await expect(page.getByTestId('library-search-input')).toHaveValue('')
    })

    test('switching to Tidal takes the tag out of the URL', async ({ page }) => {
      await open(page, '/library?tag=sacd')
      await expectTagList(page)

      await page.getByTestId('source-tidal').click()
      await expect(page).toHaveURL(/\/library$/)
      await expect(page.getByTestId('tag-albums-grid')).toHaveCount(0)

      await page.getByTestId('source-local').click()
      await expectNormalLibrary(page)
    })

    test('an old home address lands on the tag list, and back leaves it', async ({ page }) => {
      await open(page, '/library')
      await page.goto('/settings')
      await expect(page.getByTestId('settings-view')).toBeVisible()

      await page.goto('/?tag=sacd&q=miles')
      await expect(page).toHaveURL(/\/library\?tag=sacd&q=miles$/)
      await expect(page.getByTestId('library-search-input')).toHaveValue('miles')
      await expectTagList(page)

      await page.goBack()
      await expect(page).toHaveURL(/\/settings$/)
      await expect(page.getByTestId('settings-view')).toBeVisible()
      await expect(page.getByTestId('library-view')).toHaveCount(0)
    })

    test('a failed request offers a retry that shows the albums', async ({ page }) => {
      await open(page, '/library')
      await page.route(
        (url: URL) => url.pathname === '/api/tags/discogs/albums',
        (route) =>
          route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Discogs unreachable', code: 'DISCOGS_UNREACHABLE' }),
          }),
        { times: 1 },
      )
      await page.goto('/library?tag=sacd')

      const retry = page.getByTestId('tag-albums-retry')
      await expect(page.getByTestId('error-state').locator('p')).toHaveText(
        'Discogs nicht erreichbar — bitte erneut versuchen.',
      )
      await expect(retry).toHaveText('Erneut versuchen')
      await expect(retry).toBeInViewport({ ratio: 1 })

      await retry.click()
      await expectTagList(page)
      await expect(page.getByTestId('error-state')).toHaveCount(0)
    })
  })
}
