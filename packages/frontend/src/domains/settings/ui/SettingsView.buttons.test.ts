import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { getConfig, updateConfig } from '@/platform/api/configApi'
import { BUTTON_PRIMARY_CLASS, BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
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

const baseConfig = {
  lmsHost: '192.168.1.100',
  lmsPort: 9000,
  playerId: 'aa:bb:cc:dd:ee:ff',
  hasFanartKey: false,
  hasDiscogsToken: false,
  hasListenBrainzToken: true,
  isConfigured: true,
  language: 'en',
  personalRadioEnabled: false,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
} as const

type ConfigOverrides = {
  readonly hasListenBrainzToken?: boolean
  readonly personalRadioEnabled?: boolean
  readonly scrobblingEnabled?: boolean
}

type FoundElement = Omit<DOMWrapper<Element>, 'exists'>

const mountSettings = async (overrides: ConfigOverrides = {}): Promise<VueWrapper> => {
  vi.mocked(getConfig).mockResolvedValue(ok({ ...baseConfig, ...overrides }))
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

const byTestId = (wrapper: VueWrapper, testId: string): FoundElement =>
  wrapper.get(`[data-testid="${testId}"]`)

const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

const sortedTokens = (...classStrings: readonly string[]): readonly string[] =>
  sorted(classStrings.join(' ').split(' '))

const sortedClasses = (element: FoundElement): readonly string[] => sorted(element.classes())

const backgrounds = (element: FoundElement): readonly string[] =>
  element.classes().filter((name) => /(^|:)bg-/.test(name))

const switchState = (
  wrapper: VueWrapper,
  name: string,
): { readonly checked: string | undefined; readonly track: readonly string[] } => ({
  checked: byTestId(wrapper, `${name}-toggle`).attributes('aria-checked'),
  track: backgrounds(byTestId(wrapper, `${name}-indicator`)),
})

const ON = { checked: 'true', track: ['bg-selected'] } as const
const OFF = { checked: 'false', track: ['bg-track'] } as const

const SWITCH_TOKENS =
  'inline-flex min-h-11 w-11 shrink-0 cursor-pointer items-center rounded-lg -my-2.5 hover:opacity-90'
const TRACK_TOKENS =
  'relative inline-flex h-6 w-11 rounded-full border-2 border-transparent transition-colors'
const KNOB_TOKENS =
  'pointer-events-none inline-block h-5 w-5 rounded-full shadow transition-transform'

const SWITCHES = [
  { name: 'personal-radio', configKey: 'personalRadioEnabled', buttonTokens: SWITCH_TOKENS },
  {
    name: 'scrobbling',
    configKey: 'scrobblingEnabled',
    buttonTokens: `${SWITCH_TOKENS} disabled:cursor-not-allowed`,
  },
] as const

const SWITCH_CASES = SWITCHES.flatMap((entry) => [
  { ...entry, enabled: true, expected: ON },
  { ...entry, enabled: false, expected: OFF },
])

describe('SettingsView — button styles', () => {
  beforeEach(() => {
    setupTestEnv()
    localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(updateConfig).mockImplementation(
      async ({ personalRadioEnabled = false, scrobblingEnabled = false }) =>
        ok({ ...baseConfig, personalRadioEnabled, scrobblingEnabled }),
    )
  })

  it('styles the save button as exactly the shared primary button', async () => {
    const wrapper = await mountSettings()

    expect(sortedClasses(byTestId(wrapper, 'save-button'))).toEqual(
      sortedTokens(BUTTON_PRIMARY_CLASS),
    )
  })

  it('fills only the save button with the accent colour and no button with black', async () => {
    const wrapper = await mountSettings({ personalRadioEnabled: true, scrobblingEnabled: true })
    const form = byTestId(wrapper, 'settings-form')

    const accented = form
      .findAll('*')
      .filter((element) => element.classes().includes('bg-accent-fill'))
      .map((element) => element.attributes('data-testid'))
    const black = form
      .findAll('button')
      .filter((element) => element.classes().includes('bg-selected'))
      .map((element) => element.attributes('data-testid'))

    expect(accented).toEqual(['save-button'])
    expect(black).toEqual([])
  })

  it.each([
    { testId: 'discover-button', layout: 'w-full shrink-0 sm:w-auto' },
    { testId: 'list-players-button', layout: 'shrink-0' },
  ])('styles $testId as a shared secondary button', async ({ testId, layout }) => {
    const wrapper = await mountSettings()

    expect(sortedClasses(byTestId(wrapper, testId))).toEqual(
      sortedTokens(BUTTON_SECONDARY_CLASS, layout),
    )
  })

  it.each(SWITCH_CASES)(
    'gives the $name switch a 44px tap area around its track when enabled is $enabled',
    async ({ name, configKey, buttonTokens, enabled, expected }) => {
      const wrapper = await mountSettings({ [configKey]: enabled })
      const toggle = byTestId(wrapper, `${name}-toggle`)
      const track = toggle.get(`[data-testid="${name}-indicator"]`)

      expect(toggle.attributes('role')).toBe('switch')
      expect(sortedClasses(toggle)).toEqual(sortedTokens(buttonTokens))
      expect(backgrounds(toggle)).toEqual([])
      expect(sortedClasses(track)).toEqual(sortedTokens(TRACK_TOKENS, ...expected.track))
      expect(switchState(wrapper, name)).toEqual(expected)
    },
  )

  it.each(SWITCHES)('flips the $name switch and its track on every click', async ({ name }) => {
    const wrapper = await mountSettings()
    const toggle = byTestId(wrapper, `${name}-toggle`)
    expect(switchState(wrapper, name)).toEqual(OFF)

    await toggle.trigger('click')
    await flushPromises()
    expect(switchState(wrapper, name)).toEqual(ON)

    await toggle.trigger('click')
    await flushPromises()
    expect(switchState(wrapper, name)).toEqual(OFF)
  })

  it.each(SWITCHES)(
    'colours the track and knob of the $name switch by its state',
    async ({ name }) => {
      const wrapper = await mountSettings()
      const toggle = byTestId(wrapper, `${name}-toggle`)
      const track = byTestId(wrapper, `${name}-indicator`)
      const knob = track.get('span')
      const trackAndKnob = (): readonly (readonly string[])[] => [
        sortedClasses(track),
        sortedClasses(knob),
      ]
      const off = [
        sortedTokens(TRACK_TOKENS, 'bg-track'),
        sortedTokens(KNOB_TOKENS, 'translate-x-0 bg-white'),
      ]
      const on = [
        sortedTokens(TRACK_TOKENS, 'bg-selected'),
        sortedTokens(KNOB_TOKENS, 'translate-x-5 bg-on-selected'),
      ]
      expect(trackAndKnob()).toEqual(off)

      await toggle.trigger('click')
      await flushPromises()
      expect(trackAndKnob()).toEqual(on)

      await toggle.trigger('click')
      await flushPromises()
      expect(trackAndKnob()).toEqual(off)
    },
  )

  it('keeps the scrobbling switch disabled and off while scrobbling is not available', async () => {
    const wrapper = await mountSettings({ hasListenBrainzToken: false })
    const toggle = byTestId(wrapper, 'scrobbling-toggle')
    expect(toggle.attributes('disabled')).toBeDefined()

    await toggle.trigger('click')
    await flushPromises()

    expect(toggle.attributes('disabled')).toBeDefined()
    expect(switchState(wrapper, 'scrobbling')).toEqual(OFF)
    expect(updateConfig).not.toHaveBeenCalled()
  })
})
