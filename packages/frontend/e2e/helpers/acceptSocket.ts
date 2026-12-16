import type { Page } from '@playwright/test'

const SOCKET_HANDSHAKE = `0${JSON.stringify({
  sid: 'demo-transport',
  upgrades: [],
  pingInterval: 25_000,
  pingTimeout: 20_000,
  maxPayload: 1_000_000,
})}`
const SOCKET_CONNECTED = `40${JSON.stringify({ sid: 'demo-socket' })}`

export const acceptSocketConnection = async (page: Page): Promise<void> => {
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
