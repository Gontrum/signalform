import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount, VueWrapper, flushPromises } from '@vue/test-utils'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import type { Router } from 'vue-router'

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): {
    readonly isPhone: typeof isPhone
    readonly isTablet: ReturnType<typeof ref<boolean>>
    readonly isDesktop: ReturnType<typeof ref<boolean>>
  } => ({
    isPhone,
    isTablet: ref(false),
    isDesktop: ref(true),
  }),
}))

const baseConfig = {
  lmsHost: '192.168.1.100',
  lmsPort: 9000,
  playerId: 'aa:bb:cc:dd:ee:ff',
  hasLastFmKey: false,
  hasLastFmSharedSecret: false,
  hasFanartKey: false,
  hasDiscogsToken: false,
  hasListenBrainzToken: false,
  isConfigured: true,
  configuredAt: '2024-01-01T00:00:00Z',
  language: 'en' as const,
  personalRadioEnabled: false,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
}

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}))

vi.mock('@/platform/api/setupApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    discoverServers: vi.fn().mockResolvedValue(ok([])),
    getPlayers: vi.fn().mockResolvedValue(ok([])),
  }
})

vi.mock('@/platform/api/lastFmAuthApi', () => ({
  requestLastFmAuth: vi.fn().mockResolvedValue(null),
  completeLastFmAuth: vi.fn().mockResolvedValue(null),
  disconnectLastFm: vi.fn().mockResolvedValue(false),
}))

vi.mock('@/platform/api/usersApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    getUsers: vi.fn().mockResolvedValue(ok({ users: [], activeListenerId: undefined })),
    createUser: vi.fn(),
    renameUser: vi.fn(),
    deleteUser: vi.fn(),
  }
})

const settingsRoutes = [
  { path: '/', name: 'home', component: { template: '<div />' } },
  { path: '/settings', name: 'settings', component: { template: '<div />' } },
  { path: '/setup', name: 'setup', component: { template: '<div />' } },
] as const

describe('SettingsView — ListenBrainz username and token fields', () => {
  beforeEach(async () => {
    setupTestEnv()
    localStorage.clear()
    vi.clearAllMocks()
    isPhone.value = false

    const { ok } = await import('@signalform/shared')
    const { getConfig, updateConfig } = await import('@/platform/api/configApi')
    vi.mocked(getConfig).mockResolvedValue(ok(baseConfig))
    vi.mocked(updateConfig).mockResolvedValue(ok(baseConfig))
  })

  const createRouter = async (): Promise<Router> => {
    return createTestRouter([...settingsRoutes], '/settings')
  }

  const mountView = async (router: Router): Promise<VueWrapper> => {
    const wrapper = mount(SettingsView, {
      global: { plugins: [router] },
    })
    await vi.dynamicImportSettled()
    await flushPromises()
    return wrapper
  }

  const inputValue = (wrapper: VueWrapper, testId: string): string | undefined => {
    const element = wrapper.find(`[data-testid="${testId}"]`).element
    return element instanceof HTMLInputElement ? element.value : undefined
  }

  it('renders the username as a plain, non-autocorrected text field', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    const username = wrapper.find('[data-testid="listenbrainz-username-input"]')
    expect(username.exists()).toBe(true)
    expect(username.attributes('type')).toBe('text')
    expect(username.attributes('autocomplete')).toBe('username')
    expect(username.attributes('autocapitalize')).toBe('off')
    expect(username.attributes('spellcheck')).toBe('false')
    expect(username.classes()).toContain('text-base')
  })

  it('masks the token and keeps it out of autofill', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    const token = wrapper.find('[data-testid="listenbrainz-token-input"]')
    expect(token.attributes('type')).toBe('password')
    expect(token.attributes('autocomplete')).toBe('off')
    expect(token.classes()).toContain('text-base')
  })

  it('prefills the username from the loaded config', async () => {
    const { ok } = await import('@signalform/shared')
    const { getConfig } = await import('@/platform/api/configApi')
    vi.mocked(getConfig).mockResolvedValueOnce(
      ok({ ...baseConfig, listenBrainzUsername: 'lb-listener' }),
    )

    const router = await createRouter()
    const wrapper = await mountView(router)

    expect(inputValue(wrapper, 'listenbrainz-username-input')).toBe('lb-listener')
  })

  it('leaves the username empty when the config has none', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    expect(inputValue(wrapper, 'listenbrainz-username-input')).toBe('')
  })

  it('does not show the configured badge when no token is stored', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    expect(wrapper.find('[data-testid="listenbrainz-token-configured"]').exists()).toBe(false)
  })

  it('shows the configured badge but never the stored token when one is set', async () => {
    const { ok } = await import('@signalform/shared')
    const { getConfig } = await import('@/platform/api/configApi')
    vi.mocked(getConfig).mockResolvedValueOnce(ok({ ...baseConfig, hasListenBrainzToken: true }))

    const router = await createRouter()
    const wrapper = await mountView(router)

    expect(wrapper.find('[data-testid="listenbrainz-token-configured"]').exists()).toBe(true)
    expect(inputValue(wrapper, 'listenbrainz-token-input')).toBe('')
  })

  it('sends the trimmed username and the token in the update payload on save', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')
    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="listenbrainz-username-input"]').setValue('  lb-listener  ')
    await wrapper.find('[data-testid="listenbrainz-token-input"]').setValue('my-secret-lb-token')
    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        listenBrainzUsername: 'lb-listener',
        listenBrainzToken: 'my-secret-lb-token',
      }),
    )
  })

  it('omits both fields from the payload when they are left empty', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')
    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    const payload = vi.mocked(updateConfig).mock.calls[0]?.[0]
    expect(payload).toBeDefined()
    expect(payload !== undefined && 'listenBrainzToken' in payload).toBe(false)
    expect(payload !== undefined && 'listenBrainzUsername' in payload).toBe(false)
  })

  it('keeps the prefilled username in the payload without resending a token', async () => {
    const { ok } = await import('@signalform/shared')
    const { getConfig, updateConfig } = await import('@/platform/api/configApi')
    vi.mocked(getConfig).mockResolvedValueOnce(
      ok({ ...baseConfig, listenBrainzUsername: 'lb-listener', hasListenBrainzToken: true }),
    )
    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    const payload = vi.mocked(updateConfig).mock.calls[0]?.[0]
    expect(payload?.listenBrainzUsername).toBe('lb-listener')
    expect(payload !== undefined && 'listenBrainzToken' in payload).toBe(false)
  })

  it('clears the token but keeps the username after a successful save', async () => {
    const { ok } = await import('@signalform/shared')
    const { updateConfig } = await import('@/platform/api/configApi')
    vi.mocked(updateConfig).mockResolvedValueOnce(
      ok({ ...baseConfig, listenBrainzUsername: 'lb-listener', hasListenBrainzToken: true }),
    )
    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="listenbrainz-username-input"]').setValue('lb-listener')
    await wrapper.find('[data-testid="listenbrainz-token-input"]').setValue('my-secret-lb-token')
    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    expect(inputValue(wrapper, 'listenbrainz-token-input')).toBe('')
    expect(inputValue(wrapper, 'listenbrainz-username-input')).toBe('lb-listener')
    expect(wrapper.find('[data-testid="listenbrainz-token-configured"]').exists()).toBe(true)
    expect(wrapper.html()).not.toContain('my-secret-lb-token')
  })
})
