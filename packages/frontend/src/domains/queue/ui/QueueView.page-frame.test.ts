import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enableAutoUnmount, mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { ok, type QueueTrack } from '@signalform/shared'
import QueueView from './QueueView.vue'
import { clearQueue, getQueue, setRadioMode } from '@/platform/api/queueApi'
import { setupTestEnv, createTestRouter } from '@/test-utils'

enableAutoUnmount(afterEach)

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): { readonly isPhone: typeof isPhone } => ({ isPhone }),
}))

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

const tracks: readonly QueueTrack[] = [
  {
    id: '1',
    position: 1,
    title: 'Paranoid Android',
    artist: 'Radiohead',
    album: 'OK Computer',
    duration: 383,
    isCurrent: false,
    addedBy: 'user',
  },
]

const PAGE_HEADER = '[data-testid="page-header"]'
const LIST_HEADER = '[data-testid="queue-list-header"]'
const RADIO_TOGGLE = '[data-testid="radio-mode-toggle"]'
const MENU = '[data-testid="queue-menu"]'
const MENU_PANEL = '[data-testid="queue-menu-panel"]'

const LAYOUTS = [
  { layout: 'desktop', phone: false, present: LIST_HEADER, absent: PAGE_HEADER },
  { layout: 'phone', phone: true, present: PAGE_HEADER, absent: LIST_HEADER },
] as const

const mountView = async (phone: boolean): Promise<VueWrapper> => {
  isPhone.value = phone
  const router = await createTestRouter(
    [
      { path: '/queue', name: 'queue', component: { template: '<div />' } },
      { path: '/playlists', name: 'playlists', component: { template: '<div />' } },
    ],
    '/queue',
  )
  const wrapper = mount(QueueView, {
    attachTo: document.body,
    global: { plugins: [router] },
  })
  await flushPromises()
  return wrapper
}

const menuItemIds = (wrapper: VueWrapper): readonly (string | undefined)[] =>
  wrapper
    .get(MENU_PANEL)
    .findAll('[role="menuitem"]')
    .map((item) => item.attributes('data-testid'))

describe('QueueView — page frame', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(getQueue).mockResolvedValue(
      ok({ tracks, radioModeActive: false, radioBoundaryIndex: null }),
    )
    vi.mocked(setRadioMode).mockResolvedValue(
      ok({ tracks, radioModeActive: true, radioBoundaryIndex: null }),
    )
    vi.mocked(clearQueue).mockResolvedValue(ok(undefined))
  })

  describe.each(LAYOUTS)('on $layout', ({ phone, present, absent }) => {
    it('renders both actions exactly once, in the header of this layout', async () => {
      const wrapper = await mountView(phone)

      expect(wrapper.find(absent).exists()).toBe(false)
      expect(wrapper.findAll(present)).toHaveLength(1)
      expect(
        wrapper
          .get(present)
          .findAll('button')
          .map((button) => button.attributes('data-testid')),
      ).toEqual(['radio-mode-toggle', 'queue-menu'])
      expect(wrapper.findAll(RADIO_TOGGLE)).toHaveLength(1)
      expect(wrapper.findAll(MENU)).toHaveLength(1)
    })

    it('switches radio mode on through the API', async () => {
      const wrapper = await mountView(phone)
      const toggle = wrapper.get(RADIO_TOGGLE)
      expect(toggle.attributes('aria-checked')).toBe('false')

      await toggle.trigger('click')
      await flushPromises()

      expect(vi.mocked(setRadioMode).mock.calls).toEqual([[true]])
      expect(toggle.attributes('aria-checked')).toBe('true')
    })

    it('opens the menu with its items and returns focus to the trigger on Escape', async () => {
      const wrapper = await mountView(phone)
      const trigger = wrapper.get<HTMLButtonElement>(MENU)
      trigger.element.focus()

      await trigger.trigger('click')

      expect(trigger.attributes('aria-expanded')).toBe('true')
      expect(menuItemIds(wrapper)).toEqual([
        'playlists-toggle',
        'queue-select-mode-toggle',
        'queue-clear-button',
      ])

      wrapper.get<HTMLButtonElement>('[data-testid="playlists-toggle"]').element.focus()
      await wrapper.get(MENU_PANEL).trigger('keydown', { key: 'Escape' })

      expect(wrapper.find(MENU_PANEL).exists()).toBe(false)
      expect(trigger.attributes('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(trigger.element)
    })

    it('closes the menu when select mode starts', async () => {
      const wrapper = await mountView(phone)
      await wrapper.get(MENU).trigger('click')

      await wrapper.get('[data-testid="queue-select-mode-toggle"]').trigger('click')

      expect(wrapper.find(MENU_PANEL).exists()).toBe(false)
      expect(wrapper.find('[data-testid="queue-select-action-bar"]').exists()).toBe(true)
    })

    it('keeps the menu open for the clear confirmation and closes it afterwards', async () => {
      const wrapper = await mountView(phone)
      await wrapper.get(MENU).trigger('click')
      const clear = wrapper.get('[data-testid="queue-clear-button"]')

      await clear.trigger('click')
      expect(wrapper.find(MENU_PANEL).exists()).toBe(true)
      expect(clearQueue).not.toHaveBeenCalled()

      await clear.trigger('click')
      expect(clearQueue).toHaveBeenCalledTimes(1)
      expect(wrapper.find(MENU_PANEL).exists()).toBe(false)
    })

    it('closes an open menu when the layout changes away from this one', async () => {
      const wrapper = await mountView(phone)
      await wrapper.get(MENU).trigger('click')
      expect(wrapper.find(MENU_PANEL).exists()).toBe(true)

      isPhone.value = !phone
      await flushPromises()

      expect(wrapper.find(MENU_PANEL).exists()).toBe(false)
      expect(wrapper.get(absent).get(MENU).attributes('aria-expanded')).toBe('false')
    })

    it('has a surface root and exactly one level-1 heading', async () => {
      const wrapper = await mountView(phone)

      expect(wrapper.get('[data-testid="queue-view"]').classes()).toContain('bg-surface')
      const headings = wrapper.findAll('h1')
      expect(headings.map((heading) => heading.text())).toEqual(['Queue'])
      expect(headings[0]?.classes().includes('sr-only')).toBe(!phone)
    })
  })

  it('puts the desktop actions first in the list column', async () => {
    const wrapper = await mountView(false)
    const listHeader = wrapper.get(LIST_HEADER)

    expect(listHeader.element.parentElement?.firstElementChild).toBe(listHeader.element)
    expect(listHeader.classes()).toEqual(['mb-2', 'flex', 'items-center', 'justify-end', 'gap-0.5'])
  })
})
