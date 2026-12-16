import { test, expect, type Page } from '@playwright/test'
import {
  listenBrainzConfig,
  longGenresResponse,
  pagedLibraryAlbumsResponse,
} from '../helpers/fixtures.ts'
import { openFilterPopover } from '../helpers/libraryFilters.ts'
import { setupApiMocks, type ApiMocks } from '../helpers/mockApi.ts'
import {
  expectNoInnerHorizontalOverflow,
  expectVerticallyReachable,
} from '../helpers/phoneLayout.ts'

const POPOVER = '[data-testid="filter-popover"]'

const openLibrary = async (page: Page, mocks: ApiMocks = {}): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    libraryAlbums: pagedLibraryAlbumsResponse,
    libraryGenres: longGenresResponse,
    ...mocks,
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

const expectPopoverUnclipped = async (page: Page): Promise<void> => {
  const overhang = await page.getByTestId('filter-popover').evaluate((popover) => {
    const box = popover.getBoundingClientRect()
    const pane = popover.closest('[data-testid="library-view"]')?.getBoundingClientRect()
    if (pane === undefined) {
      throw new Error('The popover is not inside the library')
    }
    const contentRights = [...popover.querySelectorAll('button, input')].map(
      (control) => control.getBoundingClientRect().right,
    )
    return {
      left: Math.max(0, pane.left - box.left, -box.left),
      top: Math.max(0, pane.top - box.top, -box.top),
      right: Math.max(0, box.right - Math.min(pane.right, window.innerWidth)),
      bottom: Math.max(0, box.bottom - Math.min(pane.bottom, window.innerHeight)),
      controls: Math.max(0, Math.max(...contentRights) - box.right),
    }
  })

  expect(overhang).toEqual({ left: 0, top: 0, right: 0, bottom: 0, controls: 0 })
}

const isFocusInPopover = async (page: Page): Promise<boolean> =>
  await page
    .getByTestId('filter-popover')
    .evaluate((popover) => popover.contains(document.activeElement))

for (const { width, height } of [
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
]) {
  test.describe(`Library filter popover at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } })

    test('the first album title is on screen without scrolling', async ({ page }) => {
      await openLibrary(page)

      await expect(page.getByTestId('filter-summary')).toHaveAccessibleName(
        'Sortieren und filtern: Künstler A–Z · Alle Alben',
      )
      expect(await page.getByTestId('library-view').evaluate((view) => view.scrollTop)).toBe(0)
      await expect(page.getByTestId('album-title').first()).toBeInViewport({ ratio: 1 })
    })

    test('search field and summary button share one line', async ({ page }) => {
      await storeActiveFilters(page)
      await openLibrary(page)

      const tops = await Promise.all(
        ['library-search-input', 'filter-summary', 'filter-summary-clear'].map(
          async (testId) => (await page.getByTestId(testId).boundingBox())?.y,
        ),
      )

      expect(new Set(tops).size).toBe(1)
      await expectNoInnerHorizontalOverflow(page, `library filter row at ${width}px`)
    })

    for (const isActive of [false, true]) {
      test(`is wholly visible ${isActive ? 'with' : 'without'} active filters`, async ({
        page,
      }) => {
        if (isActive) {
          await storeActiveFilters(page)
        }
        await openLibrary(page)
        await openFilterPopover(page)

        await expectPopoverUnclipped(page)
        await expectNoInnerHorizontalOverflow(page, `open filter popover at ${width}px`)
        expect(await page.getByTestId('library-view').evaluate((view) => view.scrollTop)).toBe(0)

        const last = isActive ? 'clear-all-filters' : 'genre-filter-input'
        await expectVerticallyReachable(page, `[data-testid="${last}"]`, 'filter popover')
      })
    }

    test('makes room for the adjusted message above it', async ({ page }) => {
      await openLibrary(page)
      await openFilterPopover(page)
      await page.getByTestId('sort-chip-recently-added').click()
      await page.getByTestId('decade-chip-2010s').click()

      const message = page.getByTestId('filter-adjusted-message')
      await expect(message).toHaveCount(1)
      await expect(message).toBeInViewport({ ratio: 1 })
      await expect
        .poll(async () => {
          const messageBox = await message.boundingBox()
          const popoverBox = await page.getByTestId('filter-popover').boundingBox()
          return (popoverBox?.y ?? 0) - ((messageBox?.y ?? 0) + (messageBox?.height ?? 0))
        })
        .toBeGreaterThanOrEqual(0)
      await expectPopoverUnclipped(page)
    })
  })
}

test.describe('Library filter popover in a low window', () => {
  test.use({ viewport: { width: 1280, height: 480 } })

  test('stays reachable by scrolling the library', async ({ page }) => {
    await openLibrary(page)
    await openFilterPopover(page)

    await expectVerticallyReachable(page, POPOVER, 'low window')
    await expectNoInnerHorizontalOverflow(page, 'low window')
  })
})

test.describe('Library filter popover by keyboard', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('opens, walks to the genre field, survives the reset and returns', async ({ page }) => {
    await openLibrary(page)
    const summary = page.getByTestId('filter-summary')
    const popover = page.getByTestId('filter-popover')
    const genre = page.getByTestId('genre-filter-input')

    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(popover).toBeFocused()

    const controlCount = await popover.locator('button, input').count()
    for (let press = 0; press < controlCount; press += 1) {
      await page.keyboard.press('Tab')
      expect(await isFocusInPopover(page)).toBe(true)
      if (await genre.evaluate((field) => field === document.activeElement)) {
        break
      }
    }
    await expect(genre).toBeFocused()

    await genre.fill('Neue Deutsche Welle')
    await expect(page.getByTestId('filter-summary-text')).toHaveText(
      'Künstler A–Z · Neue Deutsche Welle',
    )

    const reset = page.getByTestId('clear-all-filters')
    const formats = popover.getByTestId('tag-chip-row').locator('button')
    for (const format of await formats.all()) {
      await page.keyboard.press('Tab')
      await expect(format).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(reset).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(reset).toHaveCount(0)
    await expect(popover).toBeVisible()

    await page.keyboard.press('Tab')
    expect(await isFocusInPopover(page)).toBe(true)

    await genre.focus()
    await page.keyboard.type('Ne')
    await page.keyboard.press('Escape')
    // The first Escape may only close the browser's own suggestion list.
    if (await popover.isVisible()) {
      await page.keyboard.press('Escape')
    }

    await expect(popover).toHaveCount(0)
    await expect(summary).toBeFocused()
  })

  test('a mouse click outside closes it and returns the focus', async ({ page }) => {
    await openLibrary(page)
    await openFilterPopover(page)

    await page.mouse.click(1000, 400)

    await expect(page.getByTestId('filter-popover')).toHaveCount(0)
    await expect(page.getByTestId('filter-summary')).toBeFocused()
  })
})
