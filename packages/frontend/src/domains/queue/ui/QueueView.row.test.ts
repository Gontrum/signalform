import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { ok, type QueueTrack } from '@signalform/shared'
import QueueView from './QueueView.vue'
import { getQueue, removeFromQueue } from '@/platform/api/queueApi'
import type { Language } from '@/types/i18n'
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
  title: string,
  overrides: Partial<QueueTrack> = {},
): QueueTrack => ({
  id: `id-${position}`,
  position,
  title,
  artist: 'Radiohead',
  album: 'OK Computer',
  duration: 261,
  isCurrent: false,
  addedBy: 'user',
  ...overrides,
})

const NORMAL_ROW = 0
const CURRENT_ROW = 1
const RADIO_ROW = 2

const tracks: readonly QueueTrack[] = [
  makeTrack(1, 'Airbag', { source: 'local' }),
  makeTrack(2, 'Karma Police', { isCurrent: true }),
  makeTrack(3, 'Lucky', { addedBy: 'radio' }),
]

const ROWS = [
  { row: 'normal', index: NORMAL_ROW },
  { row: 'current', index: CURRENT_ROW },
  { row: 'radio', index: RADIO_ROW },
] as const

const mountQueue = async (language: Language = 'en'): Promise<VueWrapper> => {
  setupTestEnv().setLanguage(language)
  vi.mocked(getQueue).mockResolvedValue(
    ok({ tracks, radioModeActive: true, radioBoundaryIndex: RADIO_ROW }),
  )
  const router = await createTestRouter(
    [{ path: '/queue', name: 'queue', component: { template: '<div />' } }],
    '/queue',
  )
  const wrapper = mount(QueueView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const enterSelectMode = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="queue-menu"]').trigger('click')
  await wrapper.get('[data-testid="queue-select-mode-toggle"]').trigger('click')
}

type FoundElement = Pick<DOMWrapper<Element>, 'findAll'>

const rowAt = (wrapper: VueWrapper, index: number): Omit<DOMWrapper<Element>, 'exists'> =>
  wrapper.get(`[data-testid="queue-track"][data-track-index="${index}"]`)

const ROW_CELLS = [
  '[data-testid="queue-track-reorder"]',
  'label',
  '[data-testid="queue-track-position"]',
  '[data-testid="queue-track-jump"]',
  '[data-testid="queue-track-remove"]',
] as const

const cellOrder = (row: FoundElement): readonly string[] =>
  row
    .findAll(ROW_CELLS.join(', '))
    .map((cell) => cell.attributes('data-testid') ?? cell.element.tagName)

const accessibleTextOf = (button: FoundElement): string =>
  button
    .findAll('p, [data-testid="queue-current-label"]')
    .map((part) => part.text())
    .join(' ')

describe('QueueView – track row', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each(ROWS)(
    'puts the title of a $row row between the handle and the remove button',
    async ({ index }) => {
      const wrapper = await mountQueue()

      expect(cellOrder(rowAt(wrapper, index))).toEqual([
        'queue-track-reorder',
        'queue-track-position',
        'queue-track-jump',
        'queue-track-remove',
      ])
    },
  )

  it.each(ROWS)(
    'swaps only the handle of a $row row for a checkbox in select mode',
    async ({ index }) => {
      const wrapper = await mountQueue()
      await enterSelectMode(wrapper)

      expect(cellOrder(rowAt(wrapper, index))).toEqual([
        'LABEL',
        'queue-track-position',
        'queue-track-jump',
      ])
    },
  )

  it('keeps the position number for wide screens only, in both modes', async () => {
    const wrapper = await mountQueue()
    const positions = (): readonly DOMWrapper<Element>[] =>
      wrapper.findAll('[data-testid="queue-track-position"]')
    const expectWideScreenOnly = (): void => {
      expect(positions().map((position) => position.text())).toEqual(['1', '2', '3'])
      expect(
        positions().every((position) =>
          ['hidden', 'sm:block'].every((name) => position.classes().includes(name)),
        ),
      ).toBe(true)
    }

    expectWideScreenOnly()
    await enterSelectMode(wrapper)
    expectWideScreenOnly()
  })

  it('hides the quality badge on phones through its wrapper', async () => {
    const wrapper = await mountQueue()
    const badge = rowAt(wrapper, NORMAL_ROW).get('[data-testid="quality-badge"]')

    expect(badge.classes()).not.toContain('hidden')
    expect(badge.element.parentElement?.classList.contains('hidden')).toBe(true)
    expect(badge.element.parentElement?.classList.contains('sm:contents')).toBe(true)
  })

  it.each([
    { language: 'en', name: 'Karma Police Now Playing Radiohead · 4:21' },
    { language: 'de', name: 'Karma Police Läuft gerade Radiohead · 4:21' },
  ] as const)('names the current row in full in $language', async ({ language, name }) => {
    const wrapper = await mountQueue(language)
    const jump = rowAt(wrapper, CURRENT_ROW).get('[data-testid="queue-track-jump"]')

    expect(accessibleTextOf(jump)).toBe(name)
    expect(jump.attributes('aria-label')).toBeUndefined()
    expect(jump.get('[data-testid="queue-current-label"]').classes()).toEqual(['sr-only'])
  })

  it('marks only the current row, with its blue background and without a visible badge', async () => {
    const wrapper = await mountQueue()

    expect(wrapper.findAll('[data-testid="queue-current-label"]')).toHaveLength(1)
    expect(rowAt(wrapper, CURRENT_ROW).classes()).toEqual(
      expect.arrayContaining(['border-l-4', 'border-accent-marker', 'bg-accent-tint']),
    )
    expect(rowAt(wrapper, NORMAL_ROW).classes()).not.toContain('bg-accent-tint')
    expect(rowAt(wrapper, RADIO_ROW).classes()).toContain('bg-accent-tint-strong/60')
  })

  it.each([
    { row: 'normal', index: NORMAL_ROW, colour: 'text-text-faint' },
    { row: 'current', index: CURRENT_ROW, colour: 'text-text-muted' },
    { row: 'radio', index: RADIO_ROW, colour: 'text-text-muted' },
  ])('colours the position and artist line of a $row row $colour', async ({ index, colour }) => {
    const wrapper = await mountQueue()
    const row = rowAt(wrapper, index)
    const artistLine = row.findAll('[data-testid="queue-track-jump"] p')[1]
    const textColours = (classes: readonly string[] | undefined): readonly string[] =>
      (classes ?? []).filter((name) => /^text-text(-|$)/.test(name))

    expect(artistLine?.text()).toContain('Radiohead · 4:21')
    expect(textColours(row.get('[data-testid="queue-track-position"]').classes())).toEqual([colour])
    expect(textColours(artistLine?.classes())).toEqual([colour])
  })

  it.each([
    { row: 'normal', index: NORMAL_ROW, colour: 'text-text' },
    { row: 'current', index: CURRENT_ROW, colour: 'text-accent-strong' },
    { row: 'radio', index: RADIO_ROW, colour: 'text-text' },
  ])('colours the title of a $row row only $colour', async ({ index, colour }) => {
    const wrapper = await mountQueue()
    const title = rowAt(wrapper, index).get('[data-testid="queue-track-jump"] p')

    expect(title.text()).toBe(tracks[index]?.title)
    expect(
      title.classes().filter((name) => name === 'text-text' || name === 'text-accent-strong'),
    ).toEqual([colour])
  })

  it.each([
    { row: 'current', index: CURRENT_ROW, restingBackground: 'bg-accent-tint' },
    { row: 'radio', index: RADIO_ROW, restingBackground: 'bg-accent-tint-strong/60' },
  ])(
    'gives a $row row one background, also as the drop target',
    async ({ index, restingBackground }) => {
      const wrapper = await mountQueue()
      const row = rowAt(wrapper, index)
      const backgrounds = (): readonly string[] =>
        row.classes().filter((name) => name.startsWith('bg-'))
      const elementFromPoint = vi.spyOn(document, 'elementFromPoint').mockReturnValue(row.element)

      expect(backgrounds()).toEqual([restingBackground])

      await rowAt(wrapper, NORMAL_ROW)
        .get('[data-testid="queue-track-reorder"]')
        .trigger('mousedown', { button: 0 })
      expect(row.attributes('data-drop-target')).toBe('true')
      expect(backgrounds()).toEqual(['bg-accent-tint'])

      wrapper.unmount()
      elementFromPoint.mockRestore()
    },
  )

  it.each([
    { row: 'normal', index: NORMAL_ROW, hover: 'hover:bg-surface-hover' },
    { row: 'current', index: CURRENT_ROW, hover: 'hover:bg-accent-tint-strong' },
    { row: 'radio', index: RADIO_ROW, hover: 'hover:bg-surface-hover' },
  ])('gives a $row row one hover background, and none while busy', async ({ index, hover }) => {
    vi.mocked(removeFromQueue).mockReturnValue(new Promise(() => {}))
    const wrapper = await mountQueue()
    const row = rowAt(wrapper, index)
    const hoverBackgrounds = (): readonly string[] =>
      row
        .get('[data-testid="queue-track-jump"]')
        .classes()
        .filter((name) => name.startsWith('hover:bg-'))

    expect(hoverBackgrounds()).toEqual([hover])

    await row.get('[data-testid="queue-track-remove"]').trigger('click')
    expect(row.attributes('data-busy')).toBe('true')
    expect(hoverBackgrounds()).toEqual([])
  })

  it('toggles a track once when the area around its checkbox is tapped', async () => {
    const wrapper = await mountQueue()
    await enterSelectMode(wrapper)
    const label = rowAt(wrapper, RADIO_ROW).get('label')
    const checkedRows = (): readonly boolean[] =>
      wrapper
        .findAll<HTMLInputElement>('[data-testid="queue-track"] label input')
        .map((input) => input.element.checked)

    await label.trigger('click')
    expect(checkedRows()).toEqual([false, false, true])

    await label.trigger('click')
    expect(checkedRows()).toEqual([false, false, false])
  })
})
