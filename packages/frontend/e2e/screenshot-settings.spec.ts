/**
 * Screenshot-only spec — not part of the CI suite.
 * Run manually after changing the settings UI:
 *
 *   cd packages/frontend
 *   pnpm exec playwright test e2e/screenshot-settings.spec.ts --project chromium
 *
 * Saves to docs/images/readme/settings.png (repo root).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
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

const SOCKET_HANDSHAKE = `0${JSON.stringify({
  sid: 'demo-transport',
  upgrades: [],
  pingInterval: 25_000,
  pingTimeout: 20_000,
  maxPayload: 1_000_000,
})}`
const SOCKET_CONNECTED = `40${JSON.stringify({ sid: 'demo-socket' })}`

const acceptSocketConnection = async (page: Page): Promise<void> => {
  let isConnected = false
  await page.route(
    (url: URL) => url.pathname.startsWith('/socket.io'),
    async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({ contentType: 'text/html', body: 'ok' })
        return
      }
      if (!new URL(route.request().url()).searchParams.has('sid')) {
        await route.fulfill({ contentType: 'text/plain', body: SOCKET_HANDSHAKE })
        return
      }
      if (!isConnected) {
        isConnected = true
        await route.fulfill({ contentType: 'text/plain', body: SOCKET_CONNECTED })
      }
      // Later polls stay open, like a server with nothing to send.
    },
  )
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
