import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow } from '../helpers/phoneLayout.ts'

const openGermanSettings = async (page: Page): Promise<() => void> => {
  await setupApiMocks(page, {
    config: {
      language: 'de',
      hasListenBrainzToken: true,
      personalRadioEnabled: true,
      scrobblingEnabled: false,
      personalRadioDiscovery: 30,
    },
  })
  let release = (): void => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/config', async (route) => {
    if (route.request().method() !== 'PUT') {
      await route.fallback()
      return
    }
    await held
    await route.fulfill({ status: 503, json: { message: 'unavailable' } })
  })
  await page.goto('/settings')
  await expect(page.getByTestId('personal-radio-toggle')).toHaveAttribute('aria-checked', 'true')
  return release
}

const expectErrorToast = async (page: Page, message: string): Promise<void> => {
  const toast = page.getByTestId('toast')
  await expect(toast).toHaveText(message)
  await expect(page.getByTestId('toast-error-icon')).toBeVisible()
  await expect(toast).toBeInViewport({ ratio: 1 })
  const text = await page.getByTestId('toast-message').evaluate((element) => ({
    hidden: element.scrollHeight - element.clientHeight,
    lines: element.clientHeight / Number.parseFloat(getComputedStyle(element).lineHeight),
  }))
  expect(text.hidden).toBe(0)
  expect(text.lines).toBeLessThanOrEqual(2)
  await expectNoInnerHorizontalOverflow(page, 'settings with toast')
}

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test.describe(`Settings that save at once at ${String(viewport.width)}px`, () => {
    test.use({ viewport })

    for (const { testId, before, after, message } of [
      {
        testId: 'personal-radio-toggle',
        before: 'true',
        after: 'false',
        message: 'Persönliches Radio: nicht gespeichert',
      },
      {
        testId: 'scrobbling-toggle',
        before: 'false',
        after: 'true',
        message: 'Scrobbling: nicht gespeichert',
      },
    ]) {
      test(`${testId} goes back when the server refuses`, async ({ page }) => {
        const release = await openGermanSettings(page)
        const control = page.getByTestId(testId)

        await control.click()
        await expect(control).toHaveAttribute('aria-checked', after)
        release()

        await expect(control).toHaveAttribute('aria-checked', before)
        await expectErrorToast(page, message)
      })
    }

    test('the discovery slider jumps back when the server refuses', async ({ page }) => {
      const release = await openGermanSettings(page)
      const slider = page.getByTestId('discovery-slider')

      await slider.fill('70')
      await expect(slider).toHaveValue('70')
      release()

      await expect(slider).toHaveValue('30')
      await expectErrorToast(page, 'Komfort ↔ Entdeckung: nicht gespeichert')
    })
  })
}
