import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { ok, type QueueTrack } from '@signalform/shared'
import QueueView from './QueueView.vue'
import { getQueue } from '@/platform/api/queueApi'
import { BUTTON_SECONDARY_CLASS, ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: vi.fn(() => ({
    socket: {},
    connectionState: { value: 'connected' },
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    onReconnect: vi.fn(),
  })),
}))

vi.mock('@/platform/api/queueApi', () => ({
  getQueue: vi.fn(),
  jumpToTrack: vi.fn(),
  removeFromQueue: vi.fn(),
  reorderQueue: vi.fn(),
  setRadioMode: vi.fn(),
  clearQueue: vi.fn(),
  removeMultipleFromQueue: vi.fn(),
}))

const makeTrack = (
  position: number,
  overrides: Partial<Pick<QueueTrack, 'isCurrent' | 'addedBy'>> = {},
): QueueTrack => ({
  id: String(position),
  position,
  title: `Track ${position}`,
  artist: 'Artist',
  album: 'Album',
  duration: 180,
  isCurrent: false,
  addedBy: 'user',
  ...overrides,
})

const NORMAL_ROW = 0
const CURRENT_ROW = 1
const RADIO_ROW = 2

const tracks: readonly QueueTrack[] = [
  makeTrack(1),
  makeTrack(2, { isCurrent: true }),
  makeTrack(3, { addedBy: 'radio' }),
]

type StyledElement = Pick<DOMWrapper<Element>, 'classes'>

const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

const sortedTokens = (classString: string): readonly string[] => sorted(classString.split(' '))

const sortedClasses = (element: StyledElement): readonly string[] => sorted(element.classes())

const withInsetOutline = (sharedClass: string): readonly string[] =>
  sortedTokens(`${sharedClass} -outline-offset-2`)

const mutedColours = (element: StyledElement): readonly string[] =>
  element.classes().filter((name) => name.startsWith('text-neutral-'))

const errorClasses = (element: StyledElement): readonly string[] =>
  element.classes().filter((name) => name.includes('error'))

const mountView = async (radioModeActive = false): Promise<VueWrapper> => {
  vi.mocked(getQueue).mockResolvedValue(
    ok({ tracks, radioModeActive, radioBoundaryIndex: RADIO_ROW }),
  )
  const router = await createTestRouter(
    [
      { path: '/queue', name: 'queue', component: { template: '<div />' } },
      { path: '/playlists', name: 'playlists', component: { template: '<div />' } },
    ],
    '/queue',
  )
  const wrapper = mount(QueueView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const openMenu = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="queue-menu"]').trigger('click')
}

const enterSelectMode = async (wrapper: VueWrapper): Promise<void> => {
  await openMenu(wrapper)
  await wrapper.get('[data-testid="queue-select-mode-toggle"]').trigger('click')
}

const getActionBarButtons = (wrapper: VueWrapper): readonly DOMWrapper<Element>[] =>
  wrapper.get('[data-testid="queue-select-action-bar"]').findAll('button')

describe('QueueView — button styles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    { state: 'off', radioModeActive: false, ariaChecked: 'false', colours: '' },
    {
      state: 'on',
      radioModeActive: true,
      ariaChecked: 'true',
      colours: ' bg-neutral-900 text-white',
    },
  ])(
    'keeps the radio toggle a shared icon button and colours only its indicator while $state',
    async ({ radioModeActive, ariaChecked, colours }) => {
      const wrapper = await mountView(radioModeActive)

      const toggle = wrapper.get('[data-testid="radio-mode-toggle"]')
      const indicator = toggle.get('[data-testid="radio-mode-indicator"]')
      expect(toggle.attributes('aria-checked')).toBe(ariaChecked)
      expect(sortedClasses(toggle)).toEqual(withInsetOutline(ICON_BUTTON_CLASS))
      expect(sortedClasses(indicator)).toEqual(
        sortedTokens(
          `flex h-9 w-9 items-center justify-center rounded-full transition-colors${colours}`,
        ),
      )
      expect(
        [...toggle.classes(), ...indicator.classes()].filter((name) => name.includes('accent')),
      ).toEqual([])
      expect(indicator.find('svg').exists()).toBe(true)
    },
  )

  it('styles the queue menu as a shared icon button', async () => {
    const wrapper = await mountView()

    expect(sortedClasses(wrapper.get('[data-testid="queue-menu"]'))).toEqual(
      withInsetOutline(ICON_BUTTON_CLASS),
    )
  })

  it('turns the clear button red only while its confirmation is pending', async () => {
    const wrapper = await mountView()
    await openMenu(wrapper)
    vi.useFakeTimers()
    const clearButton = wrapper.get('[data-testid="queue-clear-button"]')

    expect(clearButton.classes()).toContain('text-neutral-800')
    expect(errorClasses(clearButton)).toEqual([])

    await clearButton.trigger('click')
    expect(clearButton.classes()).toContain('text-error-content')
    expect(clearButton.classes()).not.toContain('text-neutral-800')

    await vi.advanceTimersByTimeAsync(2999)
    expect(clearButton.classes()).toContain('text-error-content')

    await vi.advanceTimersByTimeAsync(1)
    expect(clearButton.classes()).toContain('text-neutral-800')
    expect(errorClasses(clearButton)).toEqual([])
  })

  it.each([
    { row: 'normal', index: NORMAL_ROW, colour: 'text-neutral-500' },
    { row: 'current', index: CURRENT_ROW, colour: 'text-neutral-600' },
    { row: 'radio', index: RADIO_ROW, colour: 'text-neutral-600' },
  ])(
    'gives the remove button of a $row row the reorder button colour',
    async ({ index, colour }) => {
      const wrapper = await mountView()

      const row = wrapper.get(`[data-track-index="${index}"]`)
      const remove = row.get('[data-testid="queue-track-remove"]')
      const reorder = row.get('[data-testid="queue-track-reorder"]')
      expect(errorClasses(remove)).toEqual([])
      expect(remove.classes()).toContain('hover:text-neutral-700')
      expect(mutedColours(remove)).toEqual([colour])
      expect(mutedColours(reorder)).toEqual([colour])
    },
  )

  it('styles both select actions as shared secondary buttons with and without a selection', async () => {
    const wrapper = await mountView()
    await enterSelectMode(wrapper)
    const removeSelected = wrapper.get('[data-testid="queue-remove-selected-button"]')
    const expected = withInsetOutline(BUTTON_SECONDARY_CLASS)

    expect(removeSelected.attributes('disabled')).toBeDefined()
    expect(getActionBarButtons(wrapper).map(sortedClasses)).toEqual([expected, expected])

    await wrapper.get('[data-testid="queue-track"] input[type="checkbox"]').trigger('change')

    expect(removeSelected.attributes('disabled')).toBeUndefined()
    expect(getActionBarButtons(wrapper).map(sortedClasses)).toEqual([expected, expected])
  })
})
