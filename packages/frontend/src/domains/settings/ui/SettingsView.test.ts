import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount, VueWrapper, flushPromises } from '@vue/test-utils'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { useI18nStore } from '@/app/i18nStore'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import type { Router } from 'vue-router'

// Module-level ref so individual tests can flip isPhone before mounting; reset
// to false in beforeEach so phone-mode leaks never bleed into other tests.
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

vi.mock('@/platform/api/configApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    getConfig: vi.fn().mockResolvedValue(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        configuredAt: '2024-01-01T00:00:00Z',
        personalRadioEnabled: false,
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
      }),
    ),
    updateConfig: vi.fn().mockResolvedValue(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        configuredAt: '2024-01-01T00:00:00Z',
        personalRadioEnabled: false,
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
      }),
    ),
  }
})

vi.mock('@/platform/api/setupApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    discoverServers: vi.fn().mockResolvedValue(ok([])),
    getPlayers: vi.fn().mockResolvedValue(ok([])),
  }
})

const settingsRoutes = [
  { path: '/', name: 'home', component: { template: '<div />' } },
  { path: '/settings', name: 'settings', component: { template: '<div />' } },
  { path: '/setup', name: 'setup', component: { template: '<div />' } },
] as const

const expectInputValue = (wrapper: VueWrapper, selector: string, expected: string): void => {
  const element = wrapper.find(selector).element
  expect(element).toBeInstanceOf(HTMLInputElement)
  if (!(element instanceof HTMLInputElement)) {
    return
  }
  expect(element.value).toBe(expected)
}

const expectSelectValue = (wrapper: VueWrapper, selector: string, expected: string): void => {
  const element = wrapper.find(selector).element
  expect(element).toBeInstanceOf(HTMLSelectElement)
  if (!(element instanceof HTMLSelectElement)) {
    return
  }
  expect(element.value).toBe(expected)
}

describe('SettingsView', () => {
  beforeEach(() => {
    setupTestEnv()
    localStorage.clear()
    vi.clearAllMocks()
    isPhone.value = false
  })

  const createRouter = async (): Promise<Router> => {
    return createTestRouter([...settingsRoutes], '/settings')
  }

  const mountView = async (router: Router): Promise<VueWrapper> => {
    const wrapper = mount(SettingsView, {
      global: { plugins: [router] },
    })
    // drain onMounted async
    await vi.dynamicImportSettled()
    await flushPromises()
    return wrapper
  }

  it('loads config on mount and populates fields', async () => {
    const { getConfig } = await import('@/platform/api/configApi')
    const router = await createRouter()
    const wrapper = await mountView(router)
    expect(getConfig).toHaveBeenCalledOnce()
    expectInputValue(wrapper, '[data-testid="lms-host-input"]', '192.168.1.100')
    expectInputValue(wrapper, '[data-testid="lms-port-input"]', '9000')
    expectInputValue(wrapper, '[data-testid="player-id-input"]', 'aa:bb:cc:dd:ee:ff')
  })

  // SettingsView is a top-level route rendered inside AppLayout's left panel
  // `<main>` landmark (see src/App.vue), so its own root must be a plain
  // `<div>` to avoid a nested-landmark a11y violation (see
  // e2e/journeys/a11y.spec.ts). MainNavBar itself is now rendered exactly
  // once, globally, by App.vue — see src/App.test.ts — not by SettingsView.
  it('renders a div (not a nested main landmark) as the root element', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    expect(wrapper.find('main').exists()).toBe(false)
    expect(wrapper.find('div[data-testid="settings-view"]').exists()).toBe(true)
  })

  it('renders a PageHeader with the settings title and no back button', async () => {
    isPhone.value = true
    const router = await createRouter()
    const wrapper = await mountView(router)

    const header = wrapper.find('[data-testid="page-header"]')
    expect(header.exists()).toBe(true)
    expect(header.text()).toContain('Settings')
    expect(wrapper.find('[data-testid="page-header-back"]').exists()).toBe(false)
  })

  it('shows the PageHeader regardless of breakpoint', async () => {
    isPhone.value = true
    const router = await createRouter()
    const wrapper = await mountView(router)

    expect(wrapper.find('[data-testid="page-header"]').exists()).toBe(true)
  })

  it('renders a visually-hidden h1 with the settings title on desktop, where PageHeader is not shown', async () => {
    isPhone.value = false
    const router = await createRouter()
    const wrapper = await mountView(router)

    expect(wrapper.find('[data-testid="page-header"]').exists()).toBe(false)
    const heading = wrapper.find('h1')
    expect(heading.exists()).toBe(true)
    expect(heading.classes()).toContain('sr-only')
    expect(heading.text()).toBe('Settings')
  })

  it('populates the MAC address field from the loaded config', async () => {
    const { getConfig } = await import('@/platform/api/configApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(getConfig).mockResolvedValueOnce(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        lmsMacAddress: '00:11:22:33:44:55',
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        configuredAt: '2024-01-01T00:00:00Z',
        language: 'en',
        personalRadioEnabled: false,
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
      }),
    )

    const router = await createRouter()
    const wrapper = await mountView(router)
    expectInputValue(wrapper, '[data-testid="lms-mac-input"]', '00:11:22:33:44:55')
  })

  it('shows load error when getConfig fails', async () => {
    const { getConfig } = await import('@/platform/api/configApi')
    const { err } = await import('@signalform/shared')
    vi.mocked(getConfig).mockResolvedValueOnce(err({ type: 'NETWORK_ERROR', message: 'timeout' }))
    const router = await createRouter()
    const wrapper = await mountView(router)
    expect(wrapper.find('[data-testid="settings-load-error"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-form"]').exists()).toBe(false)
  })

  it('calls updateConfig with form values on save', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')
    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="lms-host-input"]').setValue('10.0.0.1')
    await wrapper.find('[data-testid="lms-port-input"]').setValue('9001')
    await wrapper.find('[data-testid="player-id-input"]').setValue('11:22:33:44:55:66')

    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        lmsHost: '10.0.0.1',
        lmsPort: 9001,
        playerId: '11:22:33:44:55:66',
      }),
    )
  })

  it('sends the entered MAC address on save', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')
    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="lms-mac-input"]').setValue('00:11:22:33:44:55')
    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({ lmsMacAddress: '00:11:22:33:44:55' }),
    )
  })

  it('clears the MAC address with null when the field is empty on save', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')
    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="lms-mac-input"]').setValue('')
    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(expect.objectContaining({ lmsMacAddress: null }))
  })

  it('shows success message after successful save', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-testid="save-success"]').text()).toBe('Settings saved')
    expect(wrapper.find('[data-testid="save-error"]').exists()).toBe(false)
  })

  it('updates language field from config on load', async () => {
    const { getConfig } = await import('@/platform/api/configApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(getConfig).mockResolvedValueOnce(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        configuredAt: '2024-01-01T00:00:00Z',
        language: 'de',
        personalRadioEnabled: false,
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
      }),
    )

    const router = await createRouter()
    const wrapper = await mountView(router)
    expectSelectValue(wrapper, '[data-testid="language-select"]', 'de')
  })

  it('includes language in updateConfig payload and updates i18n store', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')
    const i18nStore = useI18nStore()

    const router = await createRouter()
    const wrapper = await mountView(router)
    const select = wrapper.find('[data-testid="language-select"]')
    await select.setValue('de')

    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'de',
      }),
    )

    expect(i18nStore.currentLanguage).toBe('de')
  })

  it('shows error message after failed save', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')
    const { err } = await import('@signalform/shared')
    vi.mocked(updateConfig).mockResolvedValueOnce(
      err({ type: 'SERVER_ERROR', status: 500, message: 'Internal error' }),
    )
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="settings-form"]').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-testid="save-error"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="save-success"]').exists()).toBe(false)
  })

  it('shows discovered servers in dropdown after discover', async () => {
    const { discoverServers } = await import('@/platform/api/setupApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(discoverServers).mockResolvedValueOnce(
      ok([{ host: '192.168.1.50', port: 9000, name: 'My LMS', version: '8.5.0' }]),
    )
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="discover-button"]').trigger('click')
    await vi.dynamicImportSettled()
    expect(wrapper.find('[data-testid="server-dropdown"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="server-option"]').text()).toContain('My LMS')
  })

  it('shows discover error when no servers found', async () => {
    const { discoverServers } = await import('@/platform/api/setupApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(discoverServers).mockResolvedValueOnce(ok([]))
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="discover-button"]').trigger('click')
    await vi.dynamicImportSettled()
    expect(wrapper.find('[data-testid="discover-error"]').exists()).toBe(true)
  })

  it('populates host/port fields when server is selected from dropdown', async () => {
    const { discoverServers } = await import('@/platform/api/setupApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(discoverServers).mockResolvedValueOnce(
      ok([{ host: '192.168.1.50', port: 9000, name: 'My LMS', version: '8.5.0' }]),
    )
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="discover-button"]').trigger('click')
    await vi.dynamicImportSettled()
    await wrapper.find('[data-testid="server-option"]').trigger('click')
    expectInputValue(wrapper, '[data-testid="lms-host-input"]', '192.168.1.50')
  })

  it('shows player dropdown after list-players', async () => {
    const { getPlayers } = await import('@/platform/api/setupApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(getPlayers).mockResolvedValueOnce(
      ok([{ id: 'bb:bb:c4:1e:ea:48', name: 'Living Room', model: 'squeezelite', connected: true }]),
    )
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="list-players-button"]').trigger('click')
    await vi.dynamicImportSettled()
    expect(wrapper.find('[data-testid="player-dropdown"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="player-option"]').text()).toContain('Living Room')
  })

  it('populates player ID when player is selected from dropdown', async () => {
    const { getPlayers } = await import('@/platform/api/setupApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(getPlayers).mockResolvedValueOnce(
      ok([{ id: 'bb:bb:c4:1e:ea:48', name: 'Living Room', model: 'squeezelite', connected: true }]),
    )
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="list-players-button"]').trigger('click')
    await vi.dynamicImportSettled()
    await wrapper.find('[data-testid="player-option"]').trigger('click')
    expectInputValue(wrapper, '[data-testid="player-id-input"]', 'bb:bb:c4:1e:ea:48')
  })

  it('navigates to /setup when run-setup-button is clicked', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)
    await wrapper.find('[data-testid="run-setup-button"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('setup')
  })

  // Top-level navigation via the Search nav item is a MainNavBar behaviour —
  // MainNavBar is now rendered exactly once, globally, by App.vue (see
  // src/App.spec.ts), not by SettingsView itself. Its `nav-search` link
  // target is already covered by src/app/MainNavBar.test.ts.

  // Section heading contrast (WCAG 1.4.3)

  it('renders section headings with sufficient-contrast text-text-muted as their only text colour', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    const headings = wrapper.findAll('h2')
    expect(headings.length).toBeGreaterThan(0)
    const textColours = headings.map((heading) =>
      heading.classes().filter((name) => /^text-(text|neutral)(-|$)/.test(name)),
    )
    expect(textColours).toEqual(headings.map(() => ['text-text-muted']))
  })

  it('renders the app version footer', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    const footer = wrapper.find('[data-testid="app-version"]')
    expect(footer.exists()).toBe(true)
    expect(footer.text()).toContain('Signalform v')
  })

  it('Personal Radio toggle calls updateConfig with personalRadioEnabled', async () => {
    const { updateConfig } = await import('@/platform/api/configApi')

    const router = await createRouter()
    const wrapper = await mountView(router)

    await wrapper.find('[data-testid="personal-radio-toggle"]').trigger('click')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({ personalRadioEnabled: true }),
    )
  })

  it('discovery slider only visible when Personal Radio enabled', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    // Initially hidden
    expect(wrapper.find('[data-testid="discovery-slider-section"]').exists()).toBe(false)

    // Enable Personal Radio
    await wrapper.find('[data-testid="personal-radio-toggle"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="discovery-slider-section"]').exists()).toBe(true)
  })

  it('Personal Radio toggle has an accessible name matching its visible label', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    const toggle = wrapper.find('[data-testid="personal-radio-toggle"]')
    expect(toggle.attributes('aria-label')).toBe('Personal Radio')
  })

  it('Scrobbling toggle has an accessible name matching its visible label', async () => {
    const router = await createRouter()
    const wrapper = await mountView(router)

    const toggle = wrapper.find('[data-testid="scrobbling-toggle"]')
    expect(toggle.attributes('aria-label')).toBe('Scrobbling')
  })
})
