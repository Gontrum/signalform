/**
 * Journey: an icon button fades while it is pressed
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { localTrackSearchResponse } from '../helpers/fixtures.ts'

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 375, height: 812 }
const LIST_ROW_BUTTON_TEST_IDS = ['list-row-play-button', 'list-row-add-to-queue-button'] as const

const expectPressedFeedback = async (page: Page, button: Locator): Promise<void> => {
  await button.hover()
  await expect(button).toHaveCSS('opacity', '1')

  await page.mouse.down()
  await expect(button).toHaveCSS('opacity', '0.5')

  await page.mouse.up()
  await expect(button).toHaveCSS('opacity', '1')
}

test.describe('Icon button pressed feedback (1280px)', () => {
  test.use({ viewport: DESKTOP })

  test('the queue menu button fades while pressed', async ({ page }) => {
    await setupApiMocks(page)
    await page.goto('/queue')

    await expectPressedFeedback(page, page.getByTestId('queue-menu'))
  })

  test('a disabled icon button looks the same while pressed', async ({ page }) => {
    await setupApiMocks(page)
    await page.route('**/api/queue', () => {})
    await page.goto('/queue')
    const button = page.getByTestId('radio-mode-toggle')
    await expect(button).toBeDisabled()
    await expect(button).toHaveCSS('opacity', '0.5')

    await button.hover({ force: true })
    await page.mouse.down()
    expect(await button.evaluate((element) => element.matches(':active'))).toBe(true)
    await expect(button).toHaveCSS('opacity', '0.5')
    await page.mouse.up()
  })
})

test.describe('Icon button pressed feedback on a touch phone (375px)', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })

  for (const testId of LIST_ROW_BUTTON_TEST_IDS) {
    test(`the library ${testId} fades while pressed`, async ({ page }) => {
      await setupApiMocks(page)
      await page.goto('/library')
      expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(false)
      await page.getByTestId('list-view-button').click()

      await expectPressedFeedback(
        page,
        page.getByTestId('album-list-row').first().getByTestId(testId),
      )
    })
  }

  for (const testId of ['track-row-play', 'track-row-add-to-queue'] as const) {
    test(`the search result ${testId} fades while pressed`, async ({ page }) => {
      await setupApiMocks(page, { search: localTrackSearchResponse })
      await page.goto('/?q=test&full=true')

      await expectPressedFeedback(page, page.getByTestId(testId))
    })
  }
})
