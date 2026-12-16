import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { err, ok, type QueueTrack, type QueueUpdatedPayload } from '@signalform/shared'
import { useToastStore } from '@/app/toastStore'
import { createDeferred, setupTestEnv } from '@/test-utils'

const { websocketOnMock, onReconnectMock } = vi.hoisted(() => ({
  onReconnectMock: vi.fn<(callback: () => void) => void>(),
  websocketOnMock: vi.fn<(event: string, handler: (payload: unknown) => void) => void>(),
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

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: (): unknown => ({
    on: websocketOnMock,
    subscribe: vi.fn(),
    onReconnect: onReconnectMock,
  }),
}))

import { useQueueStore } from './useQueueStore'
import {
  getQueue,
  jumpToTrack,
  removeFromQueue,
  removeMultipleFromQueue,
  reorderQueue,
  restoreToQueue,
  setRadioMode,
  type QueueSnapshot,
} from '@/platform/api/queueApi'

const urlOf = (name: string): string => `file:///music/${name}.flac`

const queueOf = (...names: readonly string[]): readonly QueueTrack[] =>
  names.map((name, index) => ({
    id: name,
    position: index + 1,
    title: name,
    artist: 'Radiohead',
    album: 'OK Computer',
    duration: 200,
    isCurrent: index === 0,
    addedBy: 'user',
    url: urlOf(name),
  }))

const snapshotOf = (...names: readonly string[]): QueueSnapshot => ({
  tracks: [...queueOf(...names)],
  radioModeActive: false,
  radioBoundaryIndex: null,
})

const serverError = err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' } as const)

type QueueStore = ReturnType<typeof useQueueStore>

const titlesOf = (store: QueueStore): readonly string[] => store.tracks.map(({ title }) => title)

const receiveQueueUpdate = (
  timestamp: number,
  tracks: readonly QueueTrack[],
  radioModeActive = false,
): void => {
  const handler = websocketOnMock.mock.calls.findLast(
    ([event]) => event === 'player.queue.updated',
  )?.[1]
  const payload: QueueUpdatedPayload = { playerId: 'player', tracks, radioModeActive, timestamp }
  handler?.(payload)
}

const loadedStore = (tracks: readonly QueueTrack[] = queueOf('a', 'b', 'c', 'd')): QueueStore => {
  const store = useQueueStore()
  receiveQueueUpdate(1000, tracks)
  return store
}

const storeAfterRemovingB = async (): Promise<QueueStore> => {
  const store = loadedStore()
  vi.mocked(removeFromQueue).mockResolvedValue(ok(snapshotOf('a', 'c', 'd')))
  await store.removeTrack('2:b', 1)
  return store
}

const undo = async (): Promise<void> => {
  useToastStore().runAction()
  await flushPromises()
}

const LANGUAGES = [
  {
    language: 'en',
    removed: 'Removed from queue',
    undoLabel: 'Undo',
    failed: 'Could not restore track',
    one: '1 track removed',
    two: '2 tracks removed',
  },
  {
    language: 'de',
    removed: 'Aus Warteschlange entfernt',
    undoLabel: 'Rückgängig',
    failed: 'Titel nicht wiederhergestellt',
    one: '1 Titel entfernt',
    two: '2 Titel entfernt',
  },
] as const

describe('useQueueStore — undo of a removal', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    setupTestEnv()
    vi.mocked(getQueue).mockResolvedValue(ok(snapshotOf('a', 'c', 'd')))
    vi.mocked(restoreToQueue).mockResolvedValue(ok(snapshotOf('a', 'b', 'c', 'd')))
  })

  describe.each(LANGUAGES)('in $language', ({ language, removed, undoLabel, failed, one, two }) => {
    beforeEach(() => {
      setupTestEnv().setLanguage(language)
    })

    it('offers to undo a removal', async () => {
      await storeAfterRemovingB()

      const toast = useToastStore().current
      expect(toast?.message).toBe(removed)
      expect(toast?.variant).toBe('info')
      expect(toast?.action?.label).toBe(undoLabel)
    })

    it('only confirms the removal of a track without a url', async () => {
      const store = loadedStore(queueOf('a', 'b').map(({ url: _url, ...track }) => track))
      vi.mocked(removeFromQueue).mockResolvedValue(ok(snapshotOf('a')))

      await store.removeTrack('2:b', 1)

      expect(useToastStore().current?.message).toBe(removed)
      expect(useToastStore().current?.action).toBeUndefined()
    })

    it('reports a failed undo and refetches the queue', async () => {
      const store = await storeAfterRemovingB()
      vi.mocked(restoreToQueue).mockResolvedValue(serverError)

      await undo()

      expect(useToastStore().current?.message).toBe(failed)
      expect(useToastStore().current?.variant).toBe('error')
      expect(useToastStore().current?.action).toBeUndefined()
      expect(getQueue).toHaveBeenCalledTimes(1)
      expect(store.lastRestoredTrack).toBeUndefined()
      expect(store.isMutatingQueue).toBe(false)
    })

    it.each([
      { ids: ['b'], message: one },
      { ids: ['b', 'c'], message: two },
    ])('confirms a batch removal with "$message"', async ({ ids, message }) => {
      const store = loadedStore()
      vi.mocked(removeMultipleFromQueue).mockResolvedValue(ok(snapshotOf('a', 'd')))
      ids.forEach((id) => store.toggleTrackSelection(id))

      await store.removeSelectedTracks()

      expect(useToastStore().current?.message).toBe(message)
      expect(useToastStore().current?.variant).toBe('info')
      expect(useToastStore().current?.action).toBeUndefined()
    })
  })

  it('shows no toast when the removal fails', async () => {
    const store = loadedStore()
    vi.mocked(removeFromQueue).mockResolvedValue(serverError)

    await store.removeTrack('2:b', 1)

    expect(useToastStore().current).toBeUndefined()
    expect(store.lastMutationError).toBe('LMS unreachable')
  })

  it('shows no toast when the batch removal fails', async () => {
    const store = loadedStore()
    vi.mocked(removeMultipleFromQueue).mockResolvedValue(serverError)
    store.toggleTrackSelection('b')

    await store.removeSelectedTracks()

    expect(useToastStore().current).toBeUndefined()
    expect(store.lastMutationError).toBe('LMS unreachable')
  })

  it('sends the url and index from before the removal and applies the snapshot', async () => {
    const store = await storeAfterRemovingB()
    expect(titlesOf(store)).toEqual(['a', 'c', 'd'])

    await undo()

    expect(restoreToQueue).toHaveBeenCalledExactlyOnceWith(urlOf('b'), 1)
    expect(titlesOf(store)).toEqual(['a', 'b', 'c', 'd'])
    expect(store.lastRestoredTrack).toEqual({ url: urlOf('b'), index: 1 })
    expect(getQueue).not.toHaveBeenCalled()
    expect(useToastStore().current).toBeUndefined()
  })

  it('refetches the queue when the undo answers 204', async () => {
    const store = await storeAfterRemovingB()
    vi.mocked(restoreToQueue).mockResolvedValue(ok(undefined))
    vi.mocked(getQueue).mockResolvedValue(ok(snapshotOf('a', 'b', 'c', 'd')))

    await undo()

    expect(getQueue).toHaveBeenCalledTimes(1)
    expect(titlesOf(store)).toEqual(['a', 'b', 'c', 'd'])
    expect(store.lastRestoredTrack).toEqual({ url: urlOf('b'), index: 1 })
  })

  it('offers the undo when the removal answers 204', async () => {
    const store = loadedStore()
    vi.mocked(removeFromQueue).mockResolvedValue(ok(undefined))
    await store.removeTrack('2:b', 1)
    expect(titlesOf(store)).toEqual(['a', 'c', 'd'])

    await undo()

    expect(restoreToQueue).toHaveBeenCalledExactlyOnceWith(urlOf('b'), 1)
  })

  describe('while another mutation is pending', () => {
    it('waits for a reorder and then restores on top of its result', async () => {
      const store = await storeAfterRemovingB()
      const reorder = createDeferred<Awaited<ReturnType<typeof reorderQueue>>>()
      vi.mocked(reorderQueue).mockReturnValue(reorder.promise)
      vi.mocked(restoreToQueue).mockResolvedValue(ok(snapshotOf('a', 'b', 'd', 'c')))
      void store.reorderTrack('2:c', 1, 2)

      await undo()
      expect(restoreToQueue).not.toHaveBeenCalled()

      reorder.resolve(ok(snapshotOf('a', 'd', 'c')))
      await flushPromises()

      expect(restoreToQueue).toHaveBeenCalledExactlyOnceWith(urlOf('b'), 1)
      expect(titlesOf(store)).toEqual(['a', 'b', 'd', 'c'])
    })

    it('waits for a second removal even after its echo has already arrived', async () => {
      const store = await storeAfterRemovingB()
      const removal = createDeferred<Awaited<ReturnType<typeof removeFromQueue>>>()
      vi.mocked(removeFromQueue).mockReturnValue(removal.promise)
      void store.removeTrack('3:d', 2)
      await undo()

      receiveQueueUpdate(2000, queueOf('a', 'c'))
      await flushPromises()
      expect(restoreToQueue).not.toHaveBeenCalled()

      removal.resolve(ok(snapshotOf('a', 'c')))
      await flushPromises()
      expect(restoreToQueue).toHaveBeenCalledExactlyOnceWith(urlOf('b'), 1)
    })

    it('waits for a jump', async () => {
      const store = await storeAfterRemovingB()
      const jump = createDeferred<Awaited<ReturnType<typeof jumpToTrack>>>()
      vi.mocked(jumpToTrack).mockReturnValue(jump.promise)
      void store.jumpToTrack(1)

      await undo()
      expect(restoreToQueue).not.toHaveBeenCalled()

      jump.resolve(ok(snapshotOf('a', 'c', 'd')))
      await flushPromises()
      expect(titlesOf(store)).toEqual(['a', 'b', 'c', 'd'])
    })

    it('runs two waiting undos one after the other', async () => {
      const store = await storeAfterRemovingB()
      const undoB = useToastStore().current?.action?.run
      vi.mocked(removeFromQueue).mockResolvedValue(ok(snapshotOf('a', 'd')))
      await store.removeTrack('2:c', 1)
      const undoC = useToastStore().current?.action?.run
      const reorder = createDeferred<Awaited<ReturnType<typeof reorderQueue>>>()
      vi.mocked(reorderQueue).mockReturnValue(reorder.promise)
      void store.reorderTrack('2:d', 1, 0)
      const firstRestore = createDeferred<Awaited<ReturnType<typeof restoreToQueue>>>()
      vi.mocked(restoreToQueue).mockReturnValueOnce(firstRestore.promise)

      undoC?.()
      undoB?.()
      reorder.resolve(ok(snapshotOf('d', 'a')))
      await flushPromises()
      expect(restoreToQueue).toHaveBeenCalledExactlyOnceWith(urlOf('c'), 1)

      firstRestore.resolve(ok(snapshotOf('d', 'c', 'a')))
      await flushPromises()
      expect(restoreToQueue).toHaveBeenCalledTimes(2)
      expect(restoreToQueue).toHaveBeenLastCalledWith(urlOf('b'), 1)
    })

    it('blocks other queue mutations while it runs', async () => {
      const store = await storeAfterRemovingB()
      const restore = createDeferred<Awaited<ReturnType<typeof restoreToQueue>>>()
      vi.mocked(restoreToQueue).mockReturnValue(restore.promise)
      vi.mocked(removeFromQueue).mockClear()
      await undo()
      expect(store.isMutatingQueue).toBe(true)

      await store.removeTrack('1:a', 0)
      await store.reorderTrack('1:a', 0, 1)
      await store.jumpToTrack(1)
      await store.setRadioMode(true)
      expect(removeFromQueue).not.toHaveBeenCalled()
      expect(reorderQueue).not.toHaveBeenCalled()
      expect(jumpToTrack).not.toHaveBeenCalled()
      expect(setRadioMode).not.toHaveBeenCalled()

      restore.resolve(ok(snapshotOf('a', 'b', 'c', 'd')))
      await flushPromises()
      expect(store.isMutatingQueue).toBe(false)
    })
  })

  describe('with websocket echoes', () => {
    const fullQueue = ok(snapshotOf('a', 'b', 'c', 'd'))

    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it.each([
      { answer: '200', restored: fullQueue, fetches: 0 },
      { answer: '204', restored: ok(undefined), fetches: 1 },
    ])(
      'after a $answer, ignores a late echo at 1999 ms and follows updates from 2000 ms',
      async ({ restored, fetches }) => {
        const store = await storeAfterRemovingB()
        vi.mocked(restoreToQueue).mockResolvedValue(restored)
        vi.mocked(getQueue).mockResolvedValue(fullQueue)
        await undo()
        expect(getQueue).toHaveBeenCalledTimes(fetches)

        vi.advanceTimersByTime(1999)
        receiveQueueUpdate(2000, queueOf('a', 'c', 'd'))
        expect(titlesOf(store)).toEqual(['a', 'b', 'c', 'd'])
        await flushPromises()
        expect(titlesOf(store)).toEqual(['a', 'b', 'c', 'd'])
        expect(getQueue).toHaveBeenCalledTimes(fetches + 1)

        vi.advanceTimersByTime(1)
        receiveQueueUpdate(4000, queueOf('a', 'c', 'd'))
        expect(titlesOf(store)).toEqual(['a', 'c', 'd'])
        expect(getQueue).toHaveBeenCalledTimes(fetches + 1)
      },
    )

    it('counts the 2000 ms from the answer, not from the request', async () => {
      const store = await storeAfterRemovingB()
      const restore = createDeferred<Awaited<ReturnType<typeof restoreToQueue>>>()
      vi.mocked(restoreToQueue).mockReturnValue(restore.promise)
      vi.mocked(getQueue).mockResolvedValue(fullQueue)
      await undo()
      vi.advanceTimersByTime(5000)
      receiveQueueUpdate(2000, queueOf('a', 'c', 'd'), true)
      expect(store.isRadioMode).toBe(false)
      expect(getQueue).not.toHaveBeenCalled()
      restore.resolve(fullQueue)
      await flushPromises()

      vi.advanceTimersByTime(1999)
      receiveQueueUpdate(2001, queueOf('a', 'c', 'd'))

      expect(titlesOf(store)).toEqual(['a', 'b', 'c', 'd'])
    })

    it('leaves no timer behind', async () => {
      await storeAfterRemovingB()

      await undo()

      expect(vi.getTimerCount()).toBe(0)
    })

    it('shows a removal by another client within the window after asking the server', async () => {
      const store = await storeAfterRemovingB()
      await undo()
      vi.mocked(getQueue).mockResolvedValue(ok(snapshotOf('a', 'c', 'd')))

      receiveQueueUpdate(2000, queueOf('a', 'c', 'd'))
      await flushPromises()

      expect(titlesOf(store)).toEqual(['a', 'c', 'd'])
      receiveQueueUpdate(2001, queueOf('a', 'c', 'd'), true)
      expect(store.isRadioMode).toBe(true)
    })

    it('follows updates at once after a reconnect', async () => {
      const store = await storeAfterRemovingB()
      vi.mocked(getQueue).mockResolvedValue(fullQueue)
      await undo()

      onReconnectMock.mock.lastCall?.[0]()
      await flushPromises()
      receiveQueueUpdate(2000, queueOf('a', 'c', 'd'))

      expect(titlesOf(store)).toEqual(['a', 'c', 'd'])
    })

    it('keeps the restored track when the echoes of two removals arrive late', async () => {
      const store = await storeAfterRemovingB()
      vi.mocked(removeFromQueue).mockResolvedValue(ok(snapshotOf('a', 'c')))
      await store.removeTrack('3:d', 2)
      const restored = ok(snapshotOf('a', 'c', 'd'))
      vi.mocked(restoreToQueue).mockResolvedValue(restored)
      vi.mocked(getQueue).mockResolvedValue(restored)
      await undo()

      receiveQueueUpdate(2000, queueOf('a', 'c', 'd'))
      receiveQueueUpdate(2001, queueOf('a', 'c'))
      expect(titlesOf(store)).toEqual(['a', 'c', 'd'])
      await flushPromises()

      expect(titlesOf(store)).toEqual(['a', 'c', 'd'])
    })

    it('guards a second undo for its own 2000 ms', async () => {
      const store = await storeAfterRemovingB()
      vi.mocked(getQueue).mockResolvedValue(fullQueue)
      await undo()
      vi.advanceTimersByTime(1500)
      vi.mocked(removeFromQueue).mockResolvedValue(ok(snapshotOf('a', 'b', 'd')))
      await store.removeTrack('3:c', 2)
      await undo()

      vi.advanceTimersByTime(1999)
      receiveQueueUpdate(2000, queueOf('a', 'b', 'd'))
      expect(titlesOf(store)).toEqual(['a', 'b', 'c', 'd'])

      vi.advanceTimersByTime(1)
      receiveQueueUpdate(4000, queueOf('a', 'b', 'd'))
      expect(titlesOf(store)).toEqual(['a', 'b', 'd'])
    })

    it('still follows updates of the shorter queue after the undo failed', async () => {
      const store = await storeAfterRemovingB()
      vi.mocked(restoreToQueue).mockResolvedValue(serverError)
      vi.mocked(getQueue).mockResolvedValue(serverError)
      await undo()

      receiveQueueUpdate(2000, queueOf('a', 'c', 'd'), true)

      expect(store.isRadioMode).toBe(true)
    })

    it('still follows updates after the restored track was removed again', async () => {
      const store = await storeAfterRemovingB()
      await undo()
      await store.removeTrack('2:b', 1)

      receiveQueueUpdate(2000, queueOf('a', 'c', 'd'), true)

      expect(store.isRadioMode).toBe(true)
    })
  })
})
