import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/screenshot-*.spec.ts',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    // Without this the Workbox service worker answers un-cached SPA routes with offline.html.
    serviceWorkers: 'block',
  },
  webServer: {
    // The production build: the dev server would put the Vue DevTools button into every shot.
    command: 'pnpm vite preview --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
