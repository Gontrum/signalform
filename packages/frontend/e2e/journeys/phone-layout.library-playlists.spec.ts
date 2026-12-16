import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { libraryAlbumsResponse, listenBrainzConfig } from '../helpers/fixtures.ts'
import { expectNoInnerHorizontalOverflow } from '../helpers/phoneLayout.ts'

const openGermanLibrary = async (page: Page): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    libraryAlbums: libraryAlbumsResponse,
  })
  await page.goto('/library')
  await expect(page.getByTestId('album-card').first()).toBeVisible()
  await expect(page.getByTestId('source-local')).toHaveText('Lokal')
}

const playlistsLink = (page: Page): Locator => page.getByTestId('library-playlists-link')

const verticalCentreOf = async (locator: Locator): Promise<number> =>
  await locator.evaluate((element) => {
    const { top, height } = element.getBoundingClientRect()
    return top + height / 2
  })

const horizontalEdgesOf = async (
  locator: Locator,
): Promise<{ readonly left: number; readonly right: number }> =>
  await locator.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect()
    return { left, right }
  })

test.describe('Playlists link on a 375px phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('fits the app bar beside the full German title', async ({ page }) => {
    await openGermanLibrary(page)

    const header = page.getByTestId('library-view').getByTestId('page-header')
    await expect(playlistsLink(page)).toHaveCount(1)
    await expect(header.getByTestId('library-playlists-link')).toBeVisible()
    const headerEdges = await horizontalEdgesOf(header)
    const linkEdges = await horizontalEdgesOf(playlistsLink(page))
    expect(linkEdges.left).toBeGreaterThanOrEqual(headerEdges.left)
    expect(linkEdges.right).toBeLessThanOrEqual(headerEdges.right)
    await expect(header.getByTestId('library-playlists-link')).toHaveText('Playlists')

    const title = header.locator('h1')
    await expect(title).toHaveText('Bibliothek')
    const { scrollWidth, clientWidth } = await title.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }))
    expect(clientWidth).toBeGreaterThan(0)
    expect(scrollWidth, 'library title is truncated').toBeLessThanOrEqual(clientWidth)

    await expectNoInnerHorizontalOverflow(page, 'library')
  })

  test('opens the playlists screen, and back returns to the library', async ({ page }) => {
    await openGermanLibrary(page)

    await playlistsLink(page).click()
    await expect(page).toHaveURL(/\/playlists$/)
    await expect(page.getByTestId('library-view')).toHaveCount(0)

    const playlistsHeader = page.getByTestId('playlists-view').getByTestId('page-header')
    await expect(playlistsHeader.locator('h1')).toHaveText('Playlists')
    await expect(playlistsHeader.locator('h1')).toBeFocused()

    await playlistsHeader.getByTestId('page-header-back').click()
    await expect(page).toHaveURL(/\/library$/)
    await expect(page.getByTestId('playlists-view')).toHaveCount(0)
    await expect(page.getByTestId('library-view')).toBeVisible()
    await expect(playlistsLink(page)).toBeVisible()
  })
})

test.describe('Playlists link at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('shares one line with the albums and artists switch', async ({ page }) => {
    await openGermanLibrary(page)

    const row = page.getByTestId('library-controls-row')
    await expect(playlistsLink(page)).toHaveCount(1)
    await expect(row.getByTestId('library-playlists-link')).toBeInViewport({ ratio: 1 })

    const browseSwitch = row.getByTestId('browse-mode-toggle')
    const linkCentre = await verticalCentreOf(playlistsLink(page))
    expect(Math.abs(linkCentre - (await verticalCentreOf(browseSwitch)))).toBeLessThanOrEqual(1)

    const switchBox = await browseSwitch.boundingBox()
    const linkBox = await playlistsLink(page).boundingBox()
    expect(linkBox?.x ?? 0).toBeGreaterThanOrEqual((switchBox?.x ?? 0) + (switchBox?.width ?? 0))

    await expectNoInnerHorizontalOverflow(page, 'library at 1280px')
  })
})
