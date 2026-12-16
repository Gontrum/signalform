import { test, expect, type Page } from '@playwright/test'
import {
  listenBrainzConfig,
  longGenresResponse,
  pagedLibraryAlbumsResponse,
} from '../helpers/fixtures.ts'
import { openFilterPopover } from '../helpers/libraryFilters.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow } from '../helpers/phoneLayout.ts'

const ROW_GAP_PX = 8

const openLibrary = async (page: Page): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    libraryAlbums: pagedLibraryAlbumsResponse,
    libraryGenres: longGenresResponse,
  })
  await page.route('**/api/library/rescan', async (route) => {
    await route.fulfill({ status: 202, json: {} })
  })
  await page.route('**/api/library/rescan/status', async (route) => {
    await route.fulfill({
      json: { scanning: true, step: 'discovering_files', info: '', totalTime: '00:00:05' },
    })
  })
  await page.route('**/api/library/artists*', async (route) => {
    await route.fulfill({
      json: { artists: [{ id: 'a1', name: 'Einstürzende Neubauten' }], hasMore: false },
    })
  })
  await page.goto('/library')
  await expect(page.getByTestId('filter-summary-text')).toContainText('Künstler A–Z')
  await expect(page.getByTestId('album-card').first()).toBeVisible()
}

const storeActiveFilters = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    sessionStorage.setItem('library-decade-filter', '2010s')
    sessionStorage.setItem('library-genre-filter', '200')
  })
}

interface Box {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

const boxOf = async (page: Page, testId: string): Promise<Box> =>
  await page.getByTestId(testId).evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect()
    return { left, right, top, bottom }
  })

const expectClosesRow = async (page: Page, testIds: readonly string[]): Promise<void> => {
  const row = await boxOf(page, 'library-filter-row')
  const controls = await Promise.all(testIds.map(async (testId) => await boxOf(page, testId)))
  const button = await boxOf(page, 'rescan-library-button')

  expect(button.right).toBeCloseTo(row.right, 0)
  expect(button.right - button.left).toBeCloseTo(44, 0)
  expect(button.bottom - button.top).toBeCloseTo(44, 0)
  ;[...controls, button].forEach((box, index, all) => {
    expect(box.top).toBeCloseTo(row.top, 0)
    expect(box.bottom).toBeCloseTo(row.bottom, 0)
    const previous = all[index - 1]
    if (previous !== undefined) {
      expect(box.left - previous.right).toBeGreaterThanOrEqual(ROW_GAP_PX - 0.5)
    }
  })
}

for (const { width, height } of [
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
]) {
  test.describe(`Library rescan button at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } })

    test('closes the filter row without active filters', async ({ page }) => {
      await openLibrary(page)

      await expect(page.getByTestId('rescan-library-button')).toHaveAccessibleName(
        'Lokale Bibliothek aktualisieren',
      )
      await expectClosesRow(page, ['library-search-input', 'filter-summary'])
      await expectNoInnerHorizontalOverflow(page, `filter row at ${width}px`)
    })

    test('closes the filter row with active filters', async ({ page }) => {
      await storeActiveFilters(page)
      await openLibrary(page)

      await expectClosesRow(page, [
        'library-search-input',
        'filter-summary',
        'filter-summary-clear',
      ])
      await expectNoInnerHorizontalOverflow(page, `active filter row at ${width}px`)
    })

    test('closes the row in artist mode', async ({ page }) => {
      await openLibrary(page)
      await page.getByTestId('browse-mode-artists').click()
      await expect(page.getByTestId('artist-row')).toBeVisible()

      await expectClosesRow(page, ['library-search-input'])
      await expectNoInnerHorizontalOverflow(page, `artist filter row at ${width}px`)
    })

    test('shows the scan status between the row and the open popover', async ({ page }) => {
      await openLibrary(page)
      const button = page.getByTestId('rescan-library-button')
      await button.click()
      await expect(button).toBeDisabled()
      await expect(button).toHaveAccessibleName('Bibliothek wird durchsucht…')
      await expect(page.getByTestId('rescan-message')).toHaveText(
        'Bibliothek wird durchsucht… (discovering files)',
      )

      await openFilterPopover(page)

      const row = await boxOf(page, 'library-filter-row')
      const message = await boxOf(page, 'rescan-message')
      const popover = await boxOf(page, 'filter-popover')
      expect(message.top).toBeGreaterThanOrEqual(row.bottom)
      expect(popover.top).toBeGreaterThanOrEqual(message.bottom)
      expect(popover.bottom).toBeLessThanOrEqual(height)
    })
  })
}

test.describe('First album title at 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('starts right below the filter row, with no row in between', async ({ page }) => {
    await openLibrary(page)

    const controls = await boxOf(page, 'library-controls-row')
    const row = await boxOf(page, 'library-filter-row')
    const grid = await boxOf(page, 'album-grid')
    expect(row.top - controls.bottom).toBeCloseTo(24, 0)
    expect(grid.top - row.bottom).toBeCloseTo(16, 0)

    const title = await page.getByTestId('album-title').first().boundingBox()
    expect(title?.y).toBeLessThan(500)
  })
})
