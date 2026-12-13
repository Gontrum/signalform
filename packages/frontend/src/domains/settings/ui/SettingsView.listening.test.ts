import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount, VueWrapper, flushPromises } from '@vue/test-utils'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import type { Language } from '@/types/i18n'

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
  hasFanartKey: false,
  hasDiscogsToken: false,
  hasListenBrainzToken: false,
  isConfigured: true,
  configuredAt: '2024-01-01T00:00:00Z',
  language: 'en' as Language,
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

const mountView = async (language: Language = 'en'): Promise<VueWrapper> => {
  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)
  const { ok } = await import('@signalform/shared')
  const { getConfig } = await import('@/platform/api/configApi')
  vi.mocked(getConfig).mockResolvedValue(ok({ ...baseConfig, language }))
  const router = await createTestRouter(
    [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/setup', name: 'setup', component: { template: '<div />' } },
    ],
    '/settings',
  )
  const wrapper = mount(SettingsView, { global: { plugins: [router] } })
  await vi.dynamicImportSettled()
  await flushPromises()
  return wrapper
}

const isScrobblingDisabled = (wrapper: VueWrapper): boolean =>
  wrapper.find('[data-testid="scrobbling-toggle"]').attributes('disabled') !== undefined

describe('SettingsView — one global ListenBrainz account', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    isPhone.value = false
    const { ok } = await import('@signalform/shared')
    const { updateConfig } = await import('@/platform/api/configApi')
    vi.mocked(updateConfig).mockResolvedValue(ok(baseConfig))
  })

  it('renders exactly the remaining sections, ending with ListenBrainz', async () => {
    const wrapper = await mountView('en')

    expect(wrapper.findAll('h2').map((heading) => heading.text())).toEqual([
      'Integrations',
      'Experience',
      'Language',
      'API Keys',
      'ListenBrainz',
    ])
  })

  it('renders no user list and no per-user account controls', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="users-section"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="user-row"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="add-user-button"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="scrobble-target"]').exists()).toBe(false)
  })

  it('offers only the fanart, Discogs and ListenBrainz credential fields', async () => {
    const wrapper = await mountView()

    const ids = wrapper
      .findAll('input')
      .map((input) => input.attributes('id'))
      .filter((id): id is string => id !== undefined)
    expect(ids).toEqual([
      'lms-host',
      'lms-port',
      'lms-mac',
      'player-id',
      'fanart-key',
      'discogs-token',
      'listenbrainz-username',
      'listenbrainz-token',
    ])
  })

  it('describes personal radio and scrobbling as ListenBrainz features in English', async () => {
    const wrapper = await mountView('en')
    const section = wrapper.find('[data-testid="listening-section"]')

    expect(section.find('[data-testid="personal-radio-row"] p.text-xs').text()).toBe(
      'Plays music based on your ListenBrainz listening history.',
    )
    expect(section.find('[data-testid="scrobbling-row"] p.text-xs').text()).toBe(
      'Sends plays to your ListenBrainz profile. Requires a token.',
    )
  })

  it('describes personal radio and scrobbling as ListenBrainz features in German', async () => {
    const wrapper = await mountView('de')
    const section = wrapper.find('[data-testid="listening-section"]')

    expect(section.find('h2').text()).toBe('ListenBrainz')
    expect(section.find('[data-testid="personal-radio-row"] p.text-xs').text()).toBe(
      'Spielt Musik basierend auf deiner ListenBrainz-Hörhistorie.',
    )
    expect(section.find('[data-testid="scrobbling-row"] p.text-xs').text()).toBe(
      'Überträgt Wiedergaben an dein ListenBrainz-Profil. Erfordert einen Token.',
    )
  })

  it('disables the scrobbling toggle while no ListenBrainz token is stored', async () => {
    const wrapper = await mountView()

    expect(isScrobblingDisabled(wrapper)).toBe(true)
    expect(wrapper.find('[data-testid="scrobbling-row"]').classes()).toContain('opacity-50')
  })

  it('enables the scrobbling toggle when a ListenBrainz token is stored', async () => {
    const { ok } = await import('@signalform/shared')
    const { getConfig } = await import('@/platform/api/configApi')
    vi.mocked(getConfig).mockResolvedValueOnce(ok({ ...baseConfig, hasListenBrainzToken: true }))

    const wrapper = await mountView()

    expect(isScrobblingDisabled(wrapper)).toBe(false)
    expect(wrapper.find('[data-testid="scrobbling-row"]').classes()).not.toContain('opacity-50')
  })

  it('enables the scrobbling toggle right after a token is saved', async () => {
    const { ok } = await import('@signalform/shared')
    const { updateConfig } = await import('@/platform/api/configApi')
    vi.mocked(updateConfig).mockResolvedValueOnce(ok({ ...baseConfig, hasListenBrainzToken: true }))
    const wrapper = await mountView()
    expect(isScrobblingDisabled(wrapper)).toBe(true)

    await wrapper.find('[data-testid="listenbrainz-token-input"]').setValue('lb-token')
    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    expect(isScrobblingDisabled(wrapper)).toBe(false)
  })
})
