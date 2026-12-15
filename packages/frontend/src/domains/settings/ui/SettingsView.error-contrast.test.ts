import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { getConfig } from '@/platform/api/configApi'
import { discoverServers, getPlayers } from '@/platform/api/setupApi'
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

const serverError = { type: 'SERVER_ERROR', status: 503, message: 'HTTP 503' } as const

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

const expectReadableError = (wrapper: VueWrapper, testId: string): void => {
  const classes = wrapper.get(`[data-testid="${testId}"]`).classes()
  expect(classes).toContain('text-error-content')
  expect(classes).not.toContain('text-error')
}

describe('SettingsView — error text contrast', () => {
  beforeEach(() => {
    setupTestEnv()
    localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(getConfig).mockResolvedValue(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        language: 'en',
      }),
    )
    vi.mocked(discoverServers).mockResolvedValue(err(serverError))
    vi.mocked(getPlayers).mockResolvedValue(err(serverError))
  })

  it('shows the load error in the dark error colour', async () => {
    vi.mocked(getConfig).mockResolvedValue(err(serverError))

    expectReadableError(await mountSettings(), 'settings-load-error')
  })

  it.each([
    { button: 'discover-button', error: 'discover-error' },
    { button: 'list-players-button', error: 'players-error' },
  ])('shows $error in the dark error colour', async ({ button, error }) => {
    const wrapper = await mountSettings()
    await wrapper.get(`[data-testid="${button}"]`).trigger('click')
    await flushPromises()

    expectReadableError(wrapper, error)
  })
})
