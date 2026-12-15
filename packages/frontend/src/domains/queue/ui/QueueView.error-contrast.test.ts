import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { err } from '@signalform/shared'
import { getQueue } from '@/platform/api/queueApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import QueueView from './QueueView.vue'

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

describe('QueueView — error text contrast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  it('shows the queue error in the dark error colour', async () => {
    vi.mocked(getQueue).mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 503, message: 'LMS not reachable' }),
    )
    const router = await createTestRouter([
      { path: '/queue', name: 'queue', component: { template: '<div />' } },
      { path: '/playlists', name: 'playlists', component: { template: '<div />' } },
    ])
    const wrapper = mount(QueueView, { global: { plugins: [router] } })
    await flushPromises()

    const error = wrapper.get('[data-testid="queue-error"]')
    expect(error.text()).toBe('LMS not reachable')
    expect(error.classes()).toContain('text-error-content')
    expect(error.classes()).not.toContain('text-error')
  })
})
