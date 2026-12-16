/**
 * Screenshot-only spec — not part of the CI suite.
 * Run manually after changing the settings UI:
 *
 *   pnpm --filter frontend run screenshots
 *
 * Saves to docs/images/readme/settings.png (repo root).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { acceptSocketConnection } from './helpers/acceptSocket.ts'
import { setupApiMocks } from './helpers/mockApi.ts'

const OUTPUT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../docs/images/readme/settings.png',
)

const demoConfig = {
  lmsHost: 'music-server.local',
  lmsPort: 9000,
  playerId: 'player-living-room',
  hasFanartKey: true,
  hasDiscogsToken: false,
  listenBrainzUsername: 'demo_user',
  hasListenBrainzToken: true,
  isConfigured: true,
  language: 'en' as const,
  personalRadioEnabled: true,
  scrobblingEnabled: true,
  personalRadioDiscovery: 30,
}

test('screenshot: settings page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1284 })
  await setupApiMocks(page, { config: demoConfig })
  await acceptSocketConnection(page)
  await page.goto('/')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-view').waitFor({ state: 'visible' })
  // Let all sections render
  await page.waitForTimeout(400)

  await expect(page.getByTestId('save-button')).toBeInViewport({ ratio: 1 })
  await expect(page.getByTestId('transport-error-banner')).toHaveCount(0)
  await page.screenshot({ path: OUTPUT })
  console.log(`Saved → ${OUTPUT}`)
})
