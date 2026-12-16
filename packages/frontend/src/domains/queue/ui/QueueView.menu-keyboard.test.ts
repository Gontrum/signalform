import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enableAutoUnmount, mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { ok, type QueueTrack } from '@signalform/shared'
import QueueView from './QueueView.vue'
import { clearQueue, getQueue } from '@/platform/api/queueApi'
import { setupTestEnv, createTestRouter } from '@/test-utils'

enableAutoUnmount(afterEach)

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

const focusedId = (): string | null | undefined =>
  document.activeElement?.getAttribute('data-testid')

const press = async (key: string): Promise<void> => {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  )
  await flushPromises()
}

const mountWithOpenMenu = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [{ path: '/queue', name: 'queue', component: { template: '<div />' } }],
    '/queue',
  )
  const wrapper = mount(QueueView, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  await wrapper.get('[data-testid="queue-menu"]').trigger('click')
  await flushPromises()
  return wrapper
}

describe('QueueView — menu keyboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(getQueue).mockResolvedValue(
      ok({ tracks, radioModeActive: false, radioBoundaryIndex: null }),
    )
  })

  it('focuses the first entry and moves to the second on ArrowDown', async () => {
    await mountWithOpenMenu()
    expect(focusedId()).toBe('playlists-toggle')

    await press('ArrowDown')

    expect(focusedId()).toBe('queue-select-mode-toggle')
  })

  it('returns the focus to the trigger although the click never focused it', async () => {
    const wrapper = await mountWithOpenMenu()

    await press('Escape')

    expect(wrapper.find('[data-testid="queue-menu-panel"]').exists()).toBe(false)
    expect(focusedId()).toBe('queue-menu')
  })

  it('keeps the menu open and the focus on "clear queue" after the first click', async () => {
    const wrapper = await mountWithOpenMenu()
    await press('End')
    expect(focusedId()).toBe('queue-clear-button')

    await wrapper.get('[data-testid="queue-clear-button"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="queue-menu-panel"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="queue-clear-button"]').text()).toBe('Clear?')
    expect(focusedId()).toBe('queue-clear-button')
    expect(clearQueue).not.toHaveBeenCalled()
  })
})
