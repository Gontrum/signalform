import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { BUTTON_PRIMARY_CLASS, BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import { updateConfig } from '@/platform/api/configApi'
import { discoverServers, getPlayers } from '@/platform/api/setupApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SetupWizardView from './SetupWizardView.vue'

vi.mock('@/platform/api/setupApi', () => ({
  discoverServers: vi.fn(),
  getPlayers: vi.fn(),
}))

vi.mock('@/platform/api/configApi', () => ({
  updateConfig: vi.fn(),
}))

const mountWizard = async (): Promise<VueWrapper> => {
  const router = await createTestRouter([
    { path: '/setup', name: 'setup', component: SetupWizardView },
    { path: '/', name: 'home', component: { template: '<div />' } },
  ])
  return mount(SetupWizardView, { global: { plugins: [router] } })
}

const click = async (wrapper: VueWrapper, testId: string): Promise<void> => {
  await wrapper.get(`[data-testid="${testId}"]`).trigger('click')
  await flushPromises()
}

const openPlayerStep = async (): Promise<VueWrapper> => {
  const wrapper = await mountWizard()
  await click(wrapper, 'scan-button')
  await click(wrapper, 'discovered-server-item')
  await click(wrapper, 'proceed-to-player-button')
  return wrapper
}

const openKeysStep = async (): Promise<VueWrapper> => {
  const wrapper = await openPlayerStep()
  await click(wrapper, 'player-item')
  await click(wrapper, 'proceed-to-keys-button')
  return wrapper
}

const openDoneStep = async (): Promise<VueWrapper> => {
  const wrapper = await openKeysStep()
  await click(wrapper, 'save-button')
  return wrapper
}

const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

const sortedTokens = (...classStrings: readonly string[]): readonly string[] =>
  sorted(classStrings.join(' ').split(' '))

const sortedClasses = (element: Pick<DOMWrapper<Element>, 'classes'>): readonly string[] =>
  sorted(element.classes())

const classesOf = (wrapper: VueWrapper, testId: string): readonly string[] =>
  sortedClasses(wrapper.get(`[data-testid="${testId}"]`))

const visibleSteps = (wrapper: VueWrapper): readonly (string | undefined)[] =>
  wrapper
    .findAll('[data-testid^="step-"]')
    .map((element) => element.attributes('data-testid'))
    .filter((testId) => testId !== 'step-indicator')

const buttonsWithClass = (
  wrapper: VueWrapper,
  className: string,
): readonly (string | undefined)[] =>
  wrapper
    .findAll('button')
    .filter((button) => button.classes().includes(className))
    .map((button) => button.attributes('data-testid'))

const reachedSegments = (wrapper: VueWrapper): readonly boolean[] =>
  wrapper
    .findAll('[data-testid="step-indicator"] > div')
    .map((segment) => segment.classes().includes('bg-neutral-900'))

const PRIMARY_FULL = sortedTokens(BUTTON_PRIMARY_CLASS, 'w-full')
const PRIMARY_GROWING = sortedTokens(BUTTON_PRIMARY_CLASS, 'flex-1')
const SECONDARY = sortedTokens(BUTTON_SECONDARY_CLASS)
const SECONDARY_SCAN = sortedTokens(BUTTON_SECONDARY_CLASS, 'mb-4', 'w-full')

describe('SetupWizardView — button styles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(discoverServers).mockResolvedValue({
      ok: true,
      value: [
        { host: '192.168.1.100', port: 9000, name: 'Living Room LMS', version: '9.0.3' },
        { host: '192.168.1.101', port: 9000, name: 'Basement LMS', version: '8.5.2' },
      ],
    })
    vi.mocked(getPlayers).mockResolvedValue({
      ok: true,
      value: [
        { id: 'aa:bb:cc:dd:ee:01', name: 'Living Room', model: 'squeezelite', connected: true },
        { id: 'aa:bb:cc:dd:ee:02', name: 'Kitchen', model: 'squeezelite', connected: false },
      ],
    })
    vi.mocked(updateConfig).mockResolvedValue({
      ok: true,
      value: {
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:01',
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        language: 'en',
      },
    })
  })

  it.each([
    {
      step: 'step-server',
      open: mountWizard,
      primary: 'proceed-to-player-button',
      primaryClasses: PRIMARY_FULL,
      reached: [true, false, false, false],
    },
    {
      step: 'step-player',
      open: openPlayerStep,
      primary: 'proceed-to-keys-button',
      primaryClasses: PRIMARY_GROWING,
      reached: [true, true, false, false],
    },
    {
      step: 'step-keys',
      open: openKeysStep,
      primary: 'save-button',
      primaryClasses: PRIMARY_GROWING,
      reached: [true, true, true, false],
    },
    {
      step: 'step-done',
      open: openDoneStep,
      primary: 'finish-button',
      primaryClasses: PRIMARY_FULL,
      reached: [true, true, true, true],
    },
  ])(
    'fills only $primary in $step and keeps the progress bar black',
    async ({ step, open, primary, primaryClasses, reached }) => {
      const wrapper = await open()

      expect(visibleSteps(wrapper)).toEqual([step])
      expect(buttonsWithClass(wrapper, 'bg-accent-fill')).toEqual([primary])
      expect(buttonsWithClass(wrapper, 'bg-selected')).toEqual([])
      expect(buttonsWithClass(wrapper, 'bg-neutral-900')).toEqual([])
      expect(classesOf(wrapper, primary)).toEqual(primaryClasses)
      expect(reachedSegments(wrapper)).toEqual(reached)
    },
  )

  it('styles the scan button as a full-width secondary button before and after a scan', async () => {
    const wrapper = await mountWizard()
    expect(classesOf(wrapper, 'scan-button')).toEqual(SECONDARY_SCAN)

    await click(wrapper, 'scan-button')

    expect(wrapper.findAll('[data-testid="discovered-server-item"]')).toHaveLength(2)
    expect(classesOf(wrapper, 'scan-button')).toEqual(SECONDARY_SCAN)
    expect(buttonsWithClass(wrapper, 'bg-accent-fill')).toEqual(['proceed-to-player-button'])
  })

  it('styles the back button in the player step as a plain secondary button', async () => {
    const wrapper = await openPlayerStep()
    const backButtons = wrapper.findAll('button').filter((button) => button.text() === 'Back')

    expect(backButtons.map((button) => sortedClasses(button))).toEqual([SECONDARY])
  })

  it('styles the skip button in the keys step as a plain secondary button', async () => {
    expect(classesOf(await openKeysStep(), 'skip-keys-button')).toEqual(SECONDARY)
  })

  it('marks the selected server and player with a black border instead of a fill', async () => {
    const wrapper = await mountWizard()
    await click(wrapper, 'scan-button')
    await click(wrapper, 'discovered-server-item')
    expect(buttonsWithClass(wrapper, 'border-neutral-900')).toEqual(['discovered-server-item'])

    await click(wrapper, 'proceed-to-player-button')
    await click(wrapper, 'player-item')
    expect(buttonsWithClass(wrapper, 'border-neutral-900')).toEqual(['player-item'])
  })
})
