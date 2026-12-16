import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { getConfig, updateConfig } from '@/platform/api/configApi'
import { discoverServers, getPlayers } from '@/platform/api/setupApi'
import { BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import { setupTestEnv, createTestRouter } from '@/test-utils'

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

const configuredAccount = {
  lmsHost: '192.168.1.100',
  lmsPort: 9000,
  playerId: 'aa:bb:cc:dd:ee:ff',
  hasFanartKey: true,
  hasDiscogsToken: true,
  listenBrainzUsername: 'lb-listener',
  hasListenBrainzToken: true,
  isConfigured: true,
  language: 'en',
  personalRadioEnabled: true,
  scrobblingEnabled: true,
  personalRadioDiscovery: 30,
} as const

const FIELD_SECTIONS = [
  { testId: 'lms-host-input', heading: 'Music server' },
  { testId: 'lms-port-input', heading: 'Music server' },
  { testId: 'discover-button', heading: 'Music server' },
  { testId: 'server-dropdown', heading: 'Music server' },
  { testId: 'lms-mac-input', heading: 'Music server' },
  { testId: 'player-id-input', heading: 'Player' },
  { testId: 'list-players-button', heading: 'Player' },
  { testId: 'player-dropdown', heading: 'Player' },
  { testId: 'language-select', heading: 'Language' },
  { testId: 'fanart-key-input', heading: 'Artist images & tags' },
  { testId: 'discogs-token-input', heading: 'Artist images & tags' },
  { testId: 'listenbrainz-username-input', heading: 'ListenBrainz' },
  { testId: 'listenbrainz-global-hint', heading: 'ListenBrainz' },
  { testId: 'listenbrainz-token-input', heading: 'ListenBrainz' },
  { testId: 'personal-radio-toggle', heading: 'ListenBrainz' },
  { testId: 'discovery-slider', heading: 'ListenBrainz' },
  { testId: 'scrobbling-toggle', heading: 'ListenBrainz' },
] as const

const ALL_TEST_IDS = [
  'settings-view',
  'settings-form',
  'lms-host-input',
  'lms-port-input',
  'discover-button',
  'server-dropdown',
  'server-option',
  'lms-mac-input',
  'player-id-input',
  'list-players-button',
  'player-dropdown',
  'player-option',
  'language-select',
  'fanart-key-configured',
  'fanart-key-input',
  'discogs-token-configured',
  'discogs-token-input',
  'listenbrainz-username-input',
  'listenbrainz-global-hint',
  'listenbrainz-token-configured',
  'listenbrainz-token-input',
  'listening-section',
  'personal-radio-row',
  'personal-radio-toggle',
  'personal-radio-indicator',
  'discovery-slider-section',
  'discovery-slider',
  'scrobbling-row',
  'scrobbling-toggle',
  'scrobbling-indicator',
  'save-success',
  'save-button',
  'run-setup-button',
  'users-section',
  'app-version',
] as const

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

const openDropdowns = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="discover-button"]').trigger('click')
  await wrapper.get('[data-testid="list-players-button"]').trigger('click')
  await flushPromises()
}

const submitForm = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="settings-form"]').trigger('submit')
  await flushPromises()
}

const inDocumentOrder = (wrapper: VueWrapper, testIds: readonly string[]): readonly string[] =>
  wrapper
    .findAll('[data-testid]')
    .map((element) => element.attributes('data-testid') ?? '')
    .filter((testId) => testIds.includes(testId))

const headingOfSectionAround = (wrapper: VueWrapper, testId: string): string | undefined =>
  wrapper
    .get(`[data-testid="${testId}"]`)
    .element.closest('section')
    ?.querySelector('h2')
    ?.textContent?.trim()

const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

describe('SettingsView — section order', () => {
  beforeEach(() => {
    setupTestEnv()
    localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(getConfig).mockResolvedValue(ok(configuredAccount))
    vi.mocked(updateConfig).mockResolvedValue(ok(configuredAccount))
    vi.mocked(discoverServers).mockResolvedValue(
      ok([{ host: '192.168.1.50', port: 9000, name: 'Basement', version: '9.0.1' }]),
    )
    vi.mocked(getPlayers).mockResolvedValue(
      ok([{ id: 'aa:bb:cc:dd:ee:01', name: 'Kitchen', model: 'squeezelite', connected: true }]),
    )
  })

  it.each(FIELD_SECTIONS)('puts $testId in the section "$heading"', async ({ testId, heading }) => {
    const wrapper = await mountSettings()
    await openDropdowns(wrapper)

    expect(headingOfSectionAround(wrapper, testId)).toBe(heading)
  })

  it('orders the ListenBrainz section as account, personal radio, discovery, scrobbling', async () => {
    const wrapper = await mountSettings()
    const controls = [
      'scrobbling-toggle',
      'discovery-slider',
      'personal-radio-toggle',
      'listenbrainz-token-input',
      'listenbrainz-username-input',
    ]

    expect(inDocumentOrder(wrapper, controls)).toEqual([...controls].reverse())
  })

  it('keeps every testid with personal radio on and all accounts configured', async () => {
    const wrapper = await mountSettings()
    await openDropdowns(wrapper)
    await submitForm(wrapper)

    const missing = ALL_TEST_IDS.filter(
      (testId) => !wrapper.find(`[data-testid="${testId}"]`).exists(),
    )
    expect(missing).toEqual([])
  })

  it('has one submit button in the form, after every section and the save message', async () => {
    const wrapper = await mountSettings()
    await submitForm(wrapper)
    const form = wrapper.get('[data-testid="settings-form"]')

    expect(
      form.findAll('[type="submit"]').map((button) => button.attributes('data-testid')),
    ).toEqual(['save-button'])
    expect(form.findAll('button:not([type])')).toHaveLength(0)

    const blocks = form
      .findAll('section, [data-testid="save-success"], [data-testid="save-button"]')
      .map((element) => element.attributes('data-testid') ?? element.element.tagName.toLowerCase())
    expect(blocks).toEqual([
      'section',
      'section',
      'section',
      'section',
      'listening-section',
      'save-success',
      'save-button',
    ])
  })

  it('shows the save error directly before the save button', async () => {
    vi.mocked(updateConfig).mockResolvedValue(err({ type: 'NETWORK_ERROR', message: 'offline' }))
    const wrapper = await mountSettings()
    await submitForm(wrapper)

    expect(inDocumentOrder(wrapper, ['save-button', 'save-error', 'scrobbling-indicator'])).toEqual(
      ['scrobbling-indicator', 'save-error', 'save-button'],
    )
  })

  it('ends with profiles, setup button and version line, all outside the form', async () => {
    const wrapper = await mountSettings()
    const tail = ['app-version', 'run-setup-button', 'users-section', 'save-button']

    expect(inDocumentOrder(wrapper, tail)).toEqual([...tail].reverse())
    expect(wrapper.findAll('[data-testid]').at(-1)?.attributes('data-testid')).toBe('app-version')

    const form = wrapper.get('[data-testid="settings-form"]')
    expect(tail.filter((testId) => form.find(`[data-testid="${testId}"]`).exists())).toEqual([
      'save-button',
    ])
  })

  it('styles run-setup-button as exactly the shared secondary button', async () => {
    const wrapper = await mountSettings()
    const button = wrapper.get('[data-testid="run-setup-button"]')

    expect(sorted(button.classes())).toEqual(sorted(BUTTON_SECONDARY_CLASS.split(' ')))
    expect(button.attributes('type')).toBe('button')
  })

  it('hides profiles and setup button while loading and after a load error', async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof getConfig>>>()
    vi.mocked(getConfig).mockReturnValue(pending.promise)
    const wrapper = await mountSettings()
    const conditional = [
      'settings-loading',
      'settings-load-error',
      'users-section',
      'run-setup-button',
    ]

    expect(inDocumentOrder(wrapper, conditional)).toEqual(['settings-loading'])

    pending.resolve(err({ type: 'NETWORK_ERROR', message: 'offline' }))
    await flushPromises()
    expect(inDocumentOrder(wrapper, conditional)).toEqual(['settings-load-error'])
  })

  it('submits the ListenBrainz account together with the fields of the other sections', async () => {
    const wrapper = await mountSettings()
    const entries = {
      'lms-host-input': '10.0.0.5',
      'lms-port-input': '9001',
      'lms-mac-input': '11:22:33:44:55:66',
      'player-id-input': '66:55:44:33:22:11',
      'language-select': 'de',
      'fanart-key-input': 'fanart-secret',
      'discogs-token-input': 'discogs-secret',
      'listenbrainz-username-input': 'new-listener',
      'listenbrainz-token-input': 'lb-secret',
    }
    await Promise.all(
      Object.entries(entries).map(([testId, value]) =>
        wrapper.get(`[data-testid="${testId}"]`).setValue(value),
      ),
    )
    await submitForm(wrapper)

    expect(vi.mocked(updateConfig).mock.calls).toEqual([
      [
        {
          lmsHost: '10.0.0.5',
          lmsPort: 9001,
          lmsMacAddress: '11:22:33:44:55:66',
          playerId: '66:55:44:33:22:11',
          language: 'de',
          fanartApiKey: 'fanart-secret',
          discogsToken: 'discogs-secret',
          listenBrainzUsername: 'new-listener',
          listenBrainzToken: 'lb-secret',
        },
      ],
    ])
  })
})
