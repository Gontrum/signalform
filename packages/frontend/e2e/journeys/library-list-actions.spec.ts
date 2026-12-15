import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { libraryAlbumsResponse } from '../helpers/fixtures.ts'

const BUTTON_TEST_IDS = ['list-row-play-button', 'list-row-add-to-queue-button'] as const
const MIN_TARGET_PX = 44
const MIN_TITLE_PX = 100

const longTitleAlbums = {
  ...libraryAlbumsResponse,
  albums: libraryAlbumsResponse.albums.map((album) => ({
    ...album,
    title: 'Wish You Were Here (50th Anniversary Deluxe Remastered Edition)',
    artist: 'The Deodato Symphonic Orchestra & The Nova Vale Ensemble',
  })),
}

const openListView = async (page: Page): Promise<void> => {
  await setupApiMocks(page, { libraryAlbums: longTitleAlbums })
  await page.goto('/library')
  await page.getByTestId('list-view-button').click()
  await expect(page.getByTestId('album-list-row').first()).toBeVisible()
}

const supportsHover = async (page: Page): Promise<boolean> =>
  await page.evaluate(() => matchMedia('(hover: hover)').matches)

test.describe('Library list row actions on a 375px touch phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('both buttons are visible without hover and at least 44x44px', async ({ page }) => {
    await openListView(page)
    expect(await supportsHover(page)).toBe(false)

    const row = page.getByTestId('album-list-row').first()
    for (const testId of BUTTON_TEST_IDS) {
      const button = row.getByTestId(testId)
      await expect(button).toHaveCSS('opacity', '1')
      const box = await button.boundingBox()
      expect(box?.width, `${testId} width`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      expect(box?.height, `${testId} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
    }
  })

  test('the title keeps at least 100px beside the buttons', async ({ page }) => {
    await openListView(page)

    const box = await page.getByTestId('list-row-title').first().boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(MIN_TITLE_PX)
  })

  test('the library scroller does not scroll sideways', async ({ page }) => {
    await openListView(page)

    const overflow = await page
      .getByTestId('library-view')
      .evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBe(0)
  })
})

test.describe('Library list row actions on a hover-capable desktop', () => {
  test('buttons are hidden at rest and revealed by row hover', async ({ page }) => {
    await openListView(page)
    expect(await supportsHover(page)).toBe(true)
    const row = page.getByTestId('album-list-row').first()

    await page.mouse.move(0, 0)
    for (const testId of BUTTON_TEST_IDS) {
      await expect(row.getByTestId(testId)).toHaveCSS('opacity', '0')
    }

    await row.getByTestId('list-row-title').hover()
    for (const testId of BUTTON_TEST_IDS) {
      await expect(row.getByTestId(testId)).toHaveCSS('opacity', '1')
    }
  })

  test('each button is revealed by keyboard focus', async ({ page }) => {
    await openListView(page)
    const row = page.getByTestId('album-list-row').first()
    await page.mouse.move(0, 0)
    await row.focus()

    for (const testId of BUTTON_TEST_IDS) {
      const button = row.getByTestId(testId)
      await expect(button).toHaveCSS('opacity', '0')
      await page.keyboard.press('Tab')
      await expect(button).toBeFocused()
      await expect(button).toHaveCSS('opacity', '1')
    }
  })
})
