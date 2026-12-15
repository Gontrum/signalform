import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { getConfig } from '@/platform/api/configApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}))

vi.mock('@/platform/api/setupApi', () => ({
  discoverServers: vi.fn(),
  getPlayers: vi.fn(),
}))

vi.mock('@/platform/api/usersApi', async () => {
  const { ok: okResult } = await import('@signalform/shared')
  return {
    getUsers: vi.fn().mockResolvedValue(okResult({ users: [] })),
    createUser: vi.fn(),
    renameUser: vi.fn(),
    deleteUser: vi.fn(),
    setUserListenBrainz: vi.fn(),
  }
})

const mountSettings = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/setup', name: 'setup', component: { template: '<div />' } },
    ],
    '/settings',
  )
  const wrapper = mount(SettingsView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('SettingsView — success text contrast', () => {
  beforeEach(() => {
    setupTestEnv()
    localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(getConfig).mockResolvedValue(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: true,
        hasDiscogsToken: true,
        hasListenBrainzToken: true,
        isConfigured: true,
        language: 'en',
      }),
    )
  })

  it.each(['fanart-key-configured', 'discogs-token-configured', 'listenbrainz-token-configured'])(
    'shows %s in the dark success colour',
    async (testId) => {
      const wrapper = await mountSettings()

      const classes = wrapper.get(`[data-testid="${testId}"]`).classes()
      expect(classes).toContain('text-success-content')
      expect(classes).not.toContain('text-success')
    },
  )
})
