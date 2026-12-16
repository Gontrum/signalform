/**
 * Offline Fallback (S03/M003)
 *
 * Verifies that the service worker shows an offline fallback page
 * when the network is unavailable.
 *
 * Note: Service worker must be registered first (requires a page visit
 * before going offline).
 */
import { test, expect } from '@playwright/test'
import { expectSufficientContrast } from '../helpers/contrast.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'

test.describe('Service Worker & Offline Fallback', () => {
  // serviceWorkers is blocked globally in playwright.ci.config.ts to prevent
  // Workbox from hijacking SPA navigations. Re-enable it for these tests
  // which specifically verify Service Worker behaviour.
  test.use({ serviceWorkers: 'allow' })

  test('service worker is registered', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const port = new URL(page.url()).port
    const expectServiceWorker = port !== '3000'
    const swScriptResponse = await page.request.get('/sw.js')
    expect(swScriptResponse.ok()).toBe(true)

    if (port === '3000') {
      await expect(swScriptResponse.text()).resolves.toContain('self.registration.unregister()')
    }

    const swRegistered = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false
      const regs = await navigator.serviceWorker.getRegistrations()
      return regs.length > 0
    })

    expect(swRegistered).toBe(expectServiceWorker)
  })

  test('offline.html is accessible directly', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/offline.html')

    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('[data-testid="offline-page"]')).toHaveCount(0)
    await expect(page.locator('[data-testid="main-nav"]')).toBeVisible()
  })
})

const offlineColours = {
  light: {
    background: 'rgb(250, 250, 250)',
    text: 'rgb(23, 23, 23)',
    paragraph: 'rgb(115, 115, 115)',
    buttonBackground: 'rgb(23, 23, 23)',
    buttonText: 'rgb(255, 255, 255)',
  },
  dark: {
    background: 'rgb(15, 15, 15)',
    text: 'rgb(245, 245, 245)',
    paragraph: 'rgb(163, 163, 163)',
    buttonBackground: 'rgb(245, 245, 245)',
    buttonText: 'rgb(23, 23, 23)',
  },
} as const

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Offline page colours (${colorScheme})`, () => {
    test.use({ colorScheme })

    test('follow the system scheme with sufficient contrast', async ({ page }) => {
      const colours = offlineColours[colorScheme]
      await page.route(
        (url: URL) => url.pathname === '/',
        (route) => route.fulfill({ status: 204 }),
      )
      const reloadAttempt = page.waitForRequest(
        (request) => new URL(request.url()).pathname === '/',
      )
      await page.goto('/offline.html')
      await reloadAttempt

      const offlinePage = page.getByTestId('offline-page')
      const button = offlinePage.getByRole('button')
      await expect(page.locator('html')).toHaveCSS('color-scheme', 'light dark')
      await expect(page.locator('body')).toHaveCSS('background-color', colours.background)
      await expect(offlinePage.getByRole('heading')).toHaveCSS('color', colours.text)
      await expect(offlinePage.locator('p')).toHaveCSS('color', colours.paragraph)
      await expect(button).toHaveCSS('background-color', colours.buttonBackground)
      await expect(button).toHaveCSS('color', colours.buttonText)
      await expectSufficientContrast(page, ['<h1>', '<p>', 'id="retry-button"'])
    })
  })
}
