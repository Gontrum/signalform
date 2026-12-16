import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok, type QueueTrack } from '@signalform/shared'
import { useI18nStore } from '@/app/i18nStore'
import { setupTestEnv } from '@/test-utils'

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

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: (): unknown => ({ on: vi.fn(), subscribe: vi.fn(), onReconnect: vi.fn() }),
}))

import { useQueueStore } from './useQueueStore'
import {
  clearQueue,
  getQueue,
  removeFromQueue,
  removeMultipleFromQueue,
  reorderQueue,
  setRadioMode,
  type QueueSnapshot,
} from '@/platform/api/queueApi'

type Store = ReturnType<typeof useQueueStore>

type QueueError = {
  readonly ok: false
  readonly error: { readonly type: 'TIMEOUT_ERROR'; readonly message: string }
}

type FailingOperation = {
  readonly operation: string
  readonly field: 'error' | 'lastMutationError' | 'radioModeError'
  readonly failOnce: (failure: QueueError) => void
  readonly run: (store: Store) => Promise<void>
  readonly en: string
  readonly de: string
}

const timeout: QueueError = {
  ok: false,
  error: { type: 'TIMEOUT_ERROR', message: 'Queue request timed out (5s)' },
}

const tracks: readonly QueueTrack[] = ['a', 'b', 'c'].map((id, index) => ({
  id,
  position: index + 1,
  title: id,
  artist: 'Radiohead',
  album: 'OK Computer',
  duration: 200,
  isCurrent: index === 0,
  addedBy: 'user',
}))

const snapshot: QueueSnapshot = {
  tracks: [...tracks],
  radioModeActive: false,
  radioBoundaryIndex: null,
}

const operations: readonly FailingOperation[] = [
  {
    operation: 'remove',
    field: 'lastMutationError',
    failOnce: (failure) => void vi.mocked(removeFromQueue).mockResolvedValueOnce(failure),
    run: (store) => store.removeTrack('2:b', 1),
    en: 'Remove: server not responding',
    de: 'Entfernen: Server antwortet nicht',
  },
  {
    operation: 'removeSelected',
    field: 'lastMutationError',
    failOnce: (failure) => void vi.mocked(removeMultipleFromQueue).mockResolvedValueOnce(failure),
    run: async (store): Promise<void> => {
      store.toggleTrackSelection('b')
      await store.removeSelectedTracks()
    },
    en: 'Remove: server not responding',
    de: 'Entfernen: Server antwortet nicht',
  },
  {
    operation: 'reorder',
    field: 'lastMutationError',
    failOnce: (failure) => void vi.mocked(reorderQueue).mockResolvedValueOnce(failure),
    run: (store) => store.reorderTrack('2:b', 1, 2),
    en: 'Move: server not responding',
    de: 'Verschieben: Server antwortet nicht',
  },
  {
    operation: 'radioMode',
    field: 'radioModeError',
    failOnce: (failure) => void vi.mocked(setRadioMode).mockResolvedValueOnce(failure),
    run: (store) => store.setRadioMode(true),
    en: 'Radio mode: server not responding',
    de: 'Radiomodus: Server antwortet nicht',
  },
  {
    operation: 'clear',
    field: 'lastMutationError',
    failOnce: (failure) => void vi.mocked(clearQueue).mockResolvedValueOnce(failure),
    run: (store) => store.clearQueue(),
    en: 'Clear: server not responding',
    de: 'Leeren: Server antwortet nicht',
  },
  {
    operation: 'load',
    field: 'error',
    failOnce: (failure) => void vi.mocked(getQueue).mockResolvedValueOnce(failure),
    run: (store) => store.fetchQueue(),
    en: 'Load: server not responding',
    de: 'Laden: Server antwortet nicht',
  },
]

const loadedStore = (): Store => {
  const store = useQueueStore()
  store.$patch({ tracks })
  return store
}

describe('useQueueStore — language of queue errors', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    setupTestEnv()
    vi.mocked(getQueue).mockResolvedValue(ok(snapshot))
    vi.mocked(removeFromQueue).mockResolvedValue(ok(snapshot))
    vi.mocked(removeMultipleFromQueue).mockResolvedValue(ok(snapshot))
    vi.mocked(reorderQueue).mockResolvedValue(ok(snapshot))
    vi.mocked(setRadioMode).mockResolvedValue(ok(snapshot))
    vi.mocked(clearQueue).mockResolvedValue(ok(snapshot))
  })

  describe.each(operations)('$operation', ({ field, failOnce, run, en, de }) => {
    it.each([
      { language: 'en', message: en },
      { language: 'de', message: de },
    ] as const)('reports "$message"', async ({ language, message }) => {
      useI18nStore().setLanguage(language)
      const store = loadedStore()
      failOnce(timeout)

      await run(store)

      expect(store[field]).toBe(message)
    })

    it('follows a language switch while the error is shown', async () => {
      useI18nStore().setLanguage('en')
      const store = loadedStore()
      failOnce(timeout)
      await run(store)
      expect(store[field]).toBe(en)

      useI18nStore().setLanguage('de')

      expect(store[field]).toBe(de)
    })

    it('clears on the next success', async () => {
      const store = loadedStore()
      failOnce(timeout)
      await run(store)
      expect(store[field]).not.toBeNull()

      await run(store)

      expect(store[field]).toBeNull()
    })
  })

  it('keeps a failed removal on screen through the queue refresh that follows it', async () => {
    useI18nStore().setLanguage('de')
    const store = loadedStore()
    vi.mocked(removeFromQueue).mockResolvedValueOnce(timeout)

    await store.removeTrack('2:b', 1)
    await store.fetchQueue()

    expect(getQueue).toHaveBeenCalledTimes(2)
    expect(store.error).toBeNull()
    expect(store.lastMutationError).toBe('Entfernen: Server antwortet nicht')
  })
})
