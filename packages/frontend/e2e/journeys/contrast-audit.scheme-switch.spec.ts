import { test, expect } from '@playwright/test'
import { expectSufficientContrast } from '../helpers/contrast.ts'
import { listenBrainzConfig } from '../helpers/fixtures.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'

const LIGHT = { canvas: 'rgb(250, 250, 250)', text: 'rgb(23, 23, 23)', inherited: 'rgb(0, 0, 0)' }
const DARK = {
  canvas: 'rgb(15, 15, 15)',
  text: 'rgb(245, 245, 245)',
  inherited: 'rgb(245, 245, 245)',
}

test.describe('Colour scheme of the system', () => {
  test.use({ colorScheme: 'light', viewport: { width: 1280, height: 1200 } })

  test('switches page and text colours without a reload', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/settings')
    const input = page.getByTestId('lms-host-input')
    await expect(input).toBeVisible()
    const loads: string[] = []
    page.on('load', () => loads.push(page.url()))

    for (const [colorScheme, colours] of [
      ['light', LIGHT],
      ['dark', DARK],
      ['light', LIGHT],
    ] as const) {
      await page.emulateMedia({ colorScheme })
      await expect(page.locator('#app > div')).toHaveCSS('background-color', colours.canvas)
      await expect(page.getByTestId('personal-radio-row').locator('p').first()).toHaveCSS(
        'color',
        colours.text,
      )
      await expect(page.locator('body')).toHaveCSS('color', colours.inherited)
      await expect(input).toHaveCSS('color', colours.inherited)
    }
    expect(loads).toEqual([])
  })

  test('form controls without a colour class are readable in dark', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await setupApiMocks(page, { config: listenBrainzConfig })
    await page.goto('/settings')
    await expect(page.getByTestId('lms-host-input')).toHaveValue('127.0.0.1')

    await expect(page.getByTestId('lms-host-input')).toHaveCSS('color', DARK.text)
    await expect(page.getByTestId('language-select')).toHaveCSS('color', DARK.text)
    await expectSufficientContrast(page, [
      'data-testid="lms-host-input"',
      'data-testid="language-select"',
    ])
  })

  test('declares one browser bar colour per scheme', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/')

    const metas = await page
      .locator('meta[name="theme-color"]')
      .evaluateAll((elements) =>
        elements.map((element) => [element.getAttribute('media'), element.getAttribute('content')]),
      )
    expect(metas).toEqual([
      ['(prefers-color-scheme: light)', '#fafafa'],
      ['(prefers-color-scheme: dark)', '#0f0f0f'],
    ])
  })
})
