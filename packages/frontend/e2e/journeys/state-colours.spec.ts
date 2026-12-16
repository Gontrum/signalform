/**
 * Journey: controls show their state through the colour the browser computes
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { describeInBothSchemes, settle } from '../helpers/contrast.ts'
import { listenBrainzConfig, playingStatusResponse } from '../helpers/fixtures.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'

const TRANSPARENT = 'rgba(0, 0, 0, 0)'

// Hover, focus and a running transition all mask the resting colour.
const clickAndLeave = async (page: Page, control: Locator): Promise<void> => {
  await control.click()
  await expect(control).toBeEnabled()
  await control.blur()
  await settle(page)
}

describeInBothSchemes('State colours in the player', (colours) => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page, {
      config: listenBrainzConfig,
      playbackStatus: playingStatusResponse,
    })
    await page.goto('/')
  })

  test('the heart is red only while the track is loved', async ({ page }) => {
    const heart = page.getByTestId('love-button')
    await expect(heart).toHaveCSS('color', colours.textFaint)

    await clickAndLeave(page, heart)
    await expect(heart).toHaveAccessibleName('Remove like')
    await expect(heart).toHaveCSS('color', colours.error)

    await clickAndLeave(page, heart)
    await expect(heart).toHaveAccessibleName('Like track')
    await expect(heart).toHaveCSS('color', colours.textFaint)
  })

  test('the mute button is tinted red only while muted', async ({ page }) => {
    const mute = page.locator('.mute-button')
    await expect(mute).toHaveAccessibleName('Mute')
    await expect(mute).toHaveCSS('background-color', TRANSPARENT)

    await clickAndLeave(page, mute)
    await expect(mute).toHaveAccessibleName('Unmute')
    await expect(mute).toHaveCSS('background-color', colours.errorTint)

    await mute.hover()
    await expect(mute).toHaveCSS('background-color', colours.errorTintHover)

    await clickAndLeave(page, mute)
    await expect(mute).toHaveAccessibleName('Mute')
    await expect(mute).toHaveCSS('background-color', TRANSPARENT)
  })
})
