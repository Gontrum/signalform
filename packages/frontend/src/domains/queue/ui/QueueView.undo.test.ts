import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok, type QueueTrack } from '@signalform/shared'
import { useToastStore } from '@/app/toastStore'
import { createTestRouter, setupTestEnv } from '@/test-utils'

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: vi.fn(() => ({ subscribe: vi.fn(), on: vi.fn(), onReconnect: vi.fn() })),
}))

vi.mock('@/platform/api/queueApi', () => ({
  getQueue: vi.fn(),
  jumpToTrack: vi.fn(),
  removeFromQueue: vi.fn(),
  restoreToQueue: vi.fn(),
  reorderQueue: vi.fn(),
  setRadioMode: vi.fn(),
  clearQueue: vi.fn(),
  removeMultipleFromQueue: vi.fn(),
}))

import QueueView from './QueueView.vue'
import { useQueueStore } from '../shell/useQueueStore'
import {
  getQueue,
  removeFromQueue,
  restoreToQueue,
  type QueueSnapshot,
} from '@/platform/api/queueApi'

const AIRBAG = 'file:///music/airbag.flac'
const LUCKY = 'file:///music/lucky.flac'
const REMOVED_INDEX = 2

const snapshotOf = (...urls: readonly string[]): QueueSnapshot => ({
  tracks: urls.map((url, index): QueueTrack => ({
    id: url,
    position: index + 1,
    title: url === AIRBAG ? 'Airbag' : 'Lucky',
    artist: 'Radiohead',
    album: 'OK Computer',
    duration: 261,
    isCurrent: index === 0,
    addedBy: 'user',
    url,
  })),
  radioModeActive: false,
  radioBoundaryIndex: null,
})

// Airbag is queued three times, so finding the row by its url alone hits the first one.
const FULL_QUEUE = snapshotOf(AIRBAG, LUCKY, AIRBAG, LUCKY, AIRBAG)

enableAutoUnmount(afterEach)

const mountWithRemovedTrack = async (): Promise<VueWrapper> => {
  const router = await createTestRouter([
    { path: '/queue', name: 'queue', component: { template: '<div />' } },
  ])
  const wrapper = mount(QueueView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  await wrapper.findAll('[data-testid="queue-track-remove"]')[REMOVED_INDEX]?.trigger('click')
  await flushPromises()
  return wrapper
}

const undo = async (): Promise<void> => {
  useToastStore().runAction()
  await flushPromises()
}

const removeButtonAt = (wrapper: VueWrapper, index: number): Element =>
  wrapper.get(`[data-track-index="${String(index)}"] [data-testid="queue-track-remove"]`).element

describe('QueueView – focus after an undo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(getQueue).mockResolvedValue(ok(FULL_QUEUE))
    vi.mocked(removeFromQueue).mockResolvedValue(ok(snapshotOf(AIRBAG, LUCKY, LUCKY, AIRBAG)))
    vi.mocked(restoreToQueue).mockResolvedValue(ok(FULL_QUEUE))
  })

  it('moves lost focus to the remove button of the restored row', async () => {
    const wrapper = await mountWithRemovedTrack()
    expect(document.activeElement).toBe(document.body)

    await undo()

    expect(restoreToQueue).toHaveBeenCalledExactlyOnceWith(AIRBAG, REMOVED_INDEX)
    expect(document.activeElement).toBe(removeButtonAt(wrapper, REMOVED_INDEX))
  })

  it('keeps that focus when the list renders again', async () => {
    const wrapper = await mountWithRemovedTrack()
    await undo()

    await useQueueStore().fetchQueue()
    await flushPromises()

    expect(document.activeElement).toBe(removeButtonAt(wrapper, REMOVED_INDEX))
  })

  it('leaves focus alone when something else has it', async () => {
    const wrapper = await mountWithRemovedTrack()
    const menu = wrapper.get<HTMLElement>('[data-testid="queue-menu"]').element
    menu.focus()

    await undo()

    expect(document.activeElement).toBe(menu)
  })

  it('moves no focus when another track is at the restored index', async () => {
    await mountWithRemovedTrack()
    vi.mocked(restoreToQueue).mockResolvedValue(
      ok(snapshotOf(AIRBAG, LUCKY, LUCKY, AIRBAG, AIRBAG)),
    )

    await undo()

    expect(document.activeElement).toBe(document.body)
  })

  it('moves no focus when the undo fails', async () => {
    await mountWithRemovedTrack()
    vi.mocked(restoreToQueue).mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' }),
    )

    await undo()

    expect(document.activeElement).toBe(document.body)
  })
})
