import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { localAlbumSearchResult, localTrack } from '../helpers/fixtures.ts'

const ACCENT_500 = 'rgb(59, 130, 246)'
const INSET_RING = `${ACCENT_500} 0px 0px 0px 2px inset`

const searchResponse = {
  tracks: [localTrack],
  albums: [localAlbumSearchResult],
  artists: [],
  tags: [],
  query: 'test',
  totalResults: 2,
}

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const

const openResultsWithFocusedInput = async (page: Page): Promise<Locator> => {
  await setupApiMocks(page, { search: searchResponse })
  await page.goto('/')
  const input = page.getByTestId('search-input')
  await input.fill('test')
  await input.press('Enter')
  await expect(page.getByTestId('full-results-list')).toBeVisible()
  await input.focus()
  await expect(input).toBeFocused()
  return input
}

const visibleShadows = async (input: Locator): Promise<readonly string[]> => {
  const boxShadow = await input.evaluate((el) => getComputedStyle(el).boxShadow)
  return boxShadow
    .split(/,\s*(?![^(]*\))/)
    .filter((shadow) => !/^rgba\(0, 0, 0, 0\)|(?: 0px){4}(?: inset)?$/.test(shadow))
}

const horizontalEdges = async (
  locator: Locator,
): Promise<{ readonly left: number; readonly right: number }> =>
  await locator.evaluate((el) => {
    const { left, right } = el.getBoundingClientRect()
    return { left, right }
  })

test.describe('Search input focus ring in the results view', () => {
  for (const viewport of VIEWPORTS) {
    test(`is drawn inside the input at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport)
      const input = await openResultsWithFocusedInput(page)

      await expect.poll(() => visibleShadows(input)).toEqual([INSET_RING])
      await expect(input).toHaveCSS('border-color', ACCENT_500)

      const inputEdges = await horizontalEdges(input)
      const scrollerEdges = await horizontalEdges(page.getByTestId('full-results-list'))
      expect(inputEdges.left).toBeGreaterThanOrEqual(scrollerEdges.left)
      expect(inputEdges.right).toBeLessThanOrEqual(scrollerEdges.right)
    })
  }
})
