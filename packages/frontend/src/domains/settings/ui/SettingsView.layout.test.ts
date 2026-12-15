import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { getConfig } from '@/platform/api/configApi'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}))

const FORM_CONTROLS = [
  'lms-host-input',
  'lms-port-input',
  'lms-mac-input',
  'player-id-input',
  'fanart-key-input',
  'discogs-token-input',
  'language-select',
] as const

const BUTTONS = ['discover-button', 'list-players-button', 'run-setup-button'] as const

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

describe('SettingsView — control sizing', () => {
  beforeEach(() => {
    setupTestEnv()
    localStorage.clear()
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
        personalRadioEnabled: false,
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
      }),
    )
  })

  it.each(FORM_CONTROLS)('%s carries text-base and min-h-11', async (testId) => {
    const wrapper = await mountSettings()
    const classes = wrapper.get(`[data-testid="${testId}"]`).classes()

    expect(classes).toContain('text-base')
    expect(classes).not.toContain('text-sm')
    expect(classes).toContain('min-h-11')
  })

  it.each(BUTTONS)('%s carries min-h-11', async (testId) => {
    const wrapper = await mountSettings()

    expect(wrapper.get(`[data-testid="${testId}"]`).classes()).toContain('min-h-11')
  })
})
