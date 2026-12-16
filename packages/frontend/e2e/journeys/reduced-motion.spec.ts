/**
 * Journey: loading placeholders pulse, and stand still under prefers-reduced-motion
 */
import { test, expect } from '@playwright/test'
import { appScreens, mockAppScreen, type AppScreen } from '../helpers/appScreens.ts'
import { animationNamesIn, holdResponse } from '../helpers/loadingPlaceholders.ts'

const screenAt = (name: string): AppScreen => {
  const screen = appScreens.find((candidate) => candidate.name === name)
  if (screen === undefined) {
    throw new Error(`No app screen named ${name}`)
  }
  return screen
}

const placeholders = [
  {
    screen: '/',
    heldPath: '/api/library/albums',
    testId: 'recently-added-placeholders',
    bars: 15,
  },
  {
    screen: '/album/42',
    heldPath: '/api/enrichment/album',
    testId: 'album-enrichment-skeleton',
    bars: 2,
  },
  {
    screen: '/artist/unified',
    heldPath: '/api/enrichment/artist',
    testId: 'enrichment-skeleton',
    bars: 3,
  },
  {
    screen: '/artist/unified',
    heldPath: '/api/artist/top-tracks',
    testId: 'top-tracks-loading',
    bars: 45,
  },
] as const

for (const { screen, heldPath, testId, bars } of placeholders) {
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test(`${testId} on ${screen} with ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion })
      await mockAppScreen(page, screenAt(screen))
      const release = await holdResponse(page, heldPath)
      await page.goto(screenAt(screen).path)

      const placeholder = page.getByTestId(testId)
      await expect(placeholder).toBeVisible()
      await expect(placeholder.locator('.animate-pulse')).toHaveCount(bars)
      expect(await animationNamesIn(placeholder)).toEqual(
        reducedMotion === 'reduce' ? [] : Array.from({ length: bars }, () => 'pulse'),
      )

      release()
      await expect(placeholder).toHaveCount(0)
    })
  }
}
