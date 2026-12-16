import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  listenBrainzConfig,
  playingStatusResponse,
  populatedSearchResponse,
} from '../helpers/fixtures.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const fiveSuggestions = {
  suggestions: ['Nova Vale', 'Kite Harbor', 'Mira North', 'Static Bloom', 'Nova Echo'].map(
    (artist, index) => ({ id: `artist-${String(index)}`, type: 'artist' as const, artist }),
  ),
  query: 'nova',
}

type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const boxOf = async (locator: Locator): Promise<Box> => {
  const box = await locator.boundingBox()
  if (box === null) {
    throw new Error('element has no box')
  }
  return box
}

const openHome = async (page: Page): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    playbackStatus: playingStatusResponse,
    autocomplete: fiveSuggestions,
    search: populatedSearchResponse,
  })
  await page.goto('/')
  await expect(page.getByTestId('loved-radio-button')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Suche' })).toBeAttached()
}

const scrollToEnd = async (pane: Locator): Promise<number> =>
  await pane.evaluate((el) => {
    el.scrollTop = el.scrollHeight
    return el.scrollTop
  })

// Hit-tests the corners too: a bounding box stays intact when an ancestor clips it.
const expectUncovered = async (locator: Locator): Promise<void> => {
  const covered = await locator.evaluate((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect()
    const inset = 10
    return [
      [left + inset, top + inset],
      [right - inset, top + inset],
      [left + inset, bottom - inset],
      [right - inset, bottom - inset],
    ].filter(([x = 0, y = 0]) => !el.contains(document.elementFromPoint(x, y)))
  })
  expect(covered).toEqual([])
}

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const) {
  test.describe(`search home at ${String(viewport.width)}x${String(viewport.height)}`, () => {
    test.use({ viewport })

    test('the field does not move when the results appear', async ({ page }) => {
      await openHome(page)
      const field = page.getByTestId('search-input')
      const onHome = await boxOf(field)
      const pane = await boxOf(page.getByTestId('search-home'))
      expect(onHome.y - pane.y).toBeLessThanOrEqual(24)

      await field.fill('nova')
      await field.press('Enter')
      await expect(page.getByTestId('results-list')).toBeVisible()
      const inResults = await boxOf(field)

      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(inResults[key] - onHome[key]), key).toBeLessThanOrEqual(1)
      }
    })

    test('the suggestions are fully visible above the content', async ({ page }) => {
      await openHome(page)
      await page.getByTestId('search-input').fill('nova')
      await expect(page.getByTestId('suggestion-item-4')).toBeVisible()

      const dropdown = page.getByTestId('autocomplete-dropdown')
      const box = await boxOf(dropdown)
      const pane = await boxOf(page.getByTestId('search-home'))
      expect(box.y).toBeGreaterThanOrEqual(pane.y)
      expect(box.y + box.height).toBeLessThanOrEqual(pane.y + pane.height)
      await expectUncovered(dropdown)
      await expectNoInnerHorizontalOverflow(page, 'search home with suggestions')
      expect(
        (await findVerticalScrollers(page)).filter((testId) => testId !== 'right-panel'),
      ).toEqual(['search-home'])
    })

    test('the length hint is fully visible above the content', async ({ page }) => {
      await openHome(page)
      await page.getByTestId('search-input').fill('n')
      const hint = page.getByTestId('min-length-hint')
      await expect(hint).toBeVisible()
      await expectUncovered(hint)
    })

    test('nothing scrolls sideways', async ({ page }) => {
      await openHome(page)
      await expectNoInnerHorizontalOverflow(page, 'search home')
    })
  })
}

for (const { width, height, overflows } of [
  { width: 375, height: 500, overflows: false },
  { width: 667, height: 375, overflows: true },
] as const) {
  test.describe(`search home at ${String(width)}x${String(height)} with the mini player`, () => {
    test.use({ viewport: { width, height } })

    test('the field stays at the top when scrolled to the end', async ({ page }) => {
      await openHome(page)
      await expect(page.getByTestId('mini-player')).toBeVisible()
      const pane = page.getByTestId('search-home')
      const scrolled = await scrollToEnd(pane)
      if (overflows) {
        expect(scrolled).toBeGreaterThan(16)
      }

      const paneBox = await boxOf(pane)
      const field = page.getByTestId('search-field')
      const fieldBox = await boxOf(field)
      expect(Math.abs(fieldBox.y - paneBox.y - Math.max(0, 16 - scrolled))).toBeLessThanOrEqual(1)
      await expectUncovered(field)

      const last = page.getByTestId('loved-radio-button')
      const lastBox = await boxOf(last)
      expect(lastBox.y).toBeGreaterThanOrEqual(fieldBox.y + fieldBox.height)
      expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(paneBox.y + paneBox.height)
      await expectUncovered(last)
      await expectNoInnerHorizontalOverflow(page, 'scrolled search home')
    })

    test('the last suggestion can be scrolled into reach', async ({ page }) => {
      await openHome(page)
      await scrollToEnd(page.getByTestId('search-home'))
      await page.getByTestId('search-input').fill('nova')
      const footer = page.getByTestId('autocomplete-footer-hint')
      await expect(footer).toBeVisible()
      await expectUncovered(page.getByTestId('search-field'))

      const pane = page.getByTestId('search-home')
      expect(await scrollToEnd(pane)).toBeGreaterThan(0)
      const paneBox = await boxOf(pane)
      const footerBox = await boxOf(footer)
      expect(footerBox.y + footerBox.height).toBeLessThanOrEqual(paneBox.y + paneBox.height + 1)
      await expectUncovered(footer)
    })
  })
}
