import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { until } from '@vueuse/core'
import type { QueueTrack, QueueUpdatedPayload } from '@signalform/shared'
import { useI18nStore } from '@/app/i18nStore'
import { useToastStore } from '@/app/toastStore'
import { useWebSocket } from '@/app/useWebSocket'
import type { MessageKey } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'
import { buildCountLabel } from '@/domains/enrichment/core/service'
import {
  getQueue,
  jumpToTrack as apiJumpToTrack,
  removeFromQueue as apiRemoveFromQueue,
  reorderQueue as apiReorderQueue,
  restoreToQueue as apiRestoreToQueue,
  setRadioMode as apiSetRadioMode,
  clearQueue as apiClearQueue,
  removeMultipleFromQueue as apiRemoveMultipleFromQueue,
} from '@/platform/api/queueApi'
import {
  deriveRadioBoundaryIndex,
  getCurrentQueueTrack,
  getQueueOrder,
  getUpcomingQueueTracks,
  reorderQueueTracks,
} from '../core/service'
import { createQueueErrorMessage, type QueueOperation } from '../core/error-messages'
import type { QueueMutationError } from '../core/types'

type QueueStoreSnapshot = {
  readonly tracks: readonly QueueTrack[]
  readonly radioModeActive: boolean
  readonly radioBoundaryIndex: number | null
}

type RestoredTrack = {
  readonly url: string
  readonly index: number
}

type SupersededQueue = {
  readonly order: string
  readonly expiresAt: number
}

type QueueFailure = {
  readonly error: QueueMutationError
  readonly operation: QueueOperation
}

const LATE_ECHO_WINDOW_MS = 2000

const describeFailure = (t: SourceTranslator, failure: QueueFailure | undefined): string | null =>
  failure === undefined ? null : createQueueErrorMessage(t, failure.error, failure.operation)

export const useQueueStore = defineStore('queue', () => {
  const i18nStore = useI18nStore()
  const toastStore = useToastStore()
  const t = (key: MessageKey): string => i18nStore.t(key)
  const locale = (): string => i18nStore.currentLanguage

  const tracks = ref<readonly QueueTrack[]>([])
  const isLoading = ref(false)
  const loadFailure = shallowRef<QueueFailure>()
  const jumpFailed = ref(false)
  const isJumping = ref(false)
  const removeBusyTrackId = ref<string | null>(null)
  const reorderBusyTrackId = ref<string | null>(null)
  const mutationFailure = shallowRef<QueueFailure>()
  const isRadioMode = ref(false)
  const isRadioModeUpdating = ref(false)
  const radioModeFailure = shallowRef<QueueFailure>()
  const radioBoundaryIndex = ref<number | null>(null)
  const radioUnavailableMessage = ref<string | null>(null)
  const pendingQueueRefresh = ref(false)
  const activeQueueFetch = ref<Promise<void> | null>(null)
  const hasPendingQueueMutationSync = ref(false)
  const latestQueueSyncTimestamp = ref(0)
  const isSelectMode = ref(false)
  const selectedTrackIds = ref<ReadonlySet<string>>(new Set())
  const isClearingQueue = ref(false)
  const isBatchRemoving = ref(false)
  const isRemovalPending = ref(false)
  const isRestoringTrack = ref(false)
  const supersededQueue = shallowRef<SupersededQueue>()
  const lastRestoredTrack = shallowRef<RestoredTrack>()

  // Derived rather than stored: a sentence written into a ref when the jump
  // failed would keep the language that was active at that moment.
  const jumpError = computed<string | null>(() => (jumpFailed.value ? t('queue.jumpFailed') : null))
  const error = computed(() => describeFailure(t, loadFailure.value))
  const lastMutationError = computed(() => describeFailure(t, mutationFailure.value))
  const radioModeError = computed(() => describeFailure(t, radioModeFailure.value))
  const currentTrack = computed(() => getCurrentQueueTrack(tracks.value))
  const upcomingTracks = computed(() => getUpcomingQueueTracks(tracks.value))
  const selectedCount = computed(() => selectedTrackIds.value.size)
  const allTracksSelected = computed(
    () => tracks.value.length > 0 && selectedTrackIds.value.size === tracks.value.length,
  )
  const hasSelectedTracks = computed(() => selectedTrackIds.value.size > 0)
  const isMutatingQueue = computed(
    () =>
      removeBusyTrackId.value !== null ||
      reorderBusyTrackId.value !== null ||
      isRadioModeUpdating.value ||
      isClearingQueue.value ||
      isBatchRemoving.value ||
      isRestoringTrack.value,
  )
  // removeBusyTrackId is not enough: a websocket update clears it before the
  // removal has answered, and that answer would overwrite a restored track.
  const isQueueBusy = computed(
    () =>
      isMutatingQueue.value ||
      isRemovalPending.value ||
      hasPendingQueueMutationSync.value ||
      isJumping.value ||
      activeQueueFetch.value !== null,
  )

  // +1 turns "at or before the last applied state" into strictly older, so
  // in-flight echoes of that state are rejected by the < check below.
  const advanceQueueSyncTimestamp = (): void => {
    latestQueueSyncTimestamp.value = latestQueueSyncTimestamp.value + 1
  }

  const isSupersededQueue = (queue: readonly QueueTrack[]): boolean =>
    supersededQueue.value !== undefined &&
    Date.now() < supersededQueue.value.expiresAt &&
    getQueueOrder(queue) === supersededQueue.value.order

  const applyQueueUpdate = (payload: QueueUpdatedPayload): void => {
    // Only strictly older events are stale; an equal timestamp can be a
    // genuinely newer server event on the same millisecond — dropping it
    // would leave the queue stale until the next event.
    if (payload.timestamp < latestQueueSyncTimestamp.value) {
      return
    }

    // Late echo of the undone removal or a new removal elsewhere: only the server can tell.
    if (isSupersededQueue(payload.tracks)) {
      if (!isRestoringTrack.value) {
        void fetchQueue()
      }
      return
    }

    latestQueueSyncTimestamp.value = payload.timestamp
    tracks.value = payload.tracks
    isRadioMode.value = payload.radioModeActive
    radioBoundaryIndex.value = payload.radioBoundaryIndex ?? null
    removeBusyTrackId.value = null
    reorderBusyTrackId.value = null
    mutationFailure.value = undefined
  }

  const applyQueueSnapshot = (snapshot: QueueStoreSnapshot): void => {
    if (isSupersededQueue(snapshot.tracks)) {
      supersededQueue.value = undefined
    }
    tracks.value = snapshot.tracks
    isRadioMode.value = snapshot.radioModeActive
    radioBoundaryIndex.value = snapshot.radioBoundaryIndex
  }

  const resetMutationState = (): void => {
    removeBusyTrackId.value = null
    reorderBusyTrackId.value = null
    mutationFailure.value = undefined
  }

  const commitQueueSnapshot = (snapshot: QueueStoreSnapshot): void => {
    advanceQueueSyncTimestamp()
    applyQueueSnapshot(snapshot)
    hasPendingQueueMutationSync.value = false
    isJumping.value = false
    jumpFailed.value = false
    resetMutationState()
  }

  const fetchQueue = async (): Promise<void> => {
    if (activeQueueFetch.value !== null) {
      pendingQueueRefresh.value = true
      await activeQueueFetch.value
      return
    }

    // Only the initial load (empty store) shows the loading state. Background
    // resyncs (reconnect, visibilitychange) with a populated queue swap data
    // silently so QueueView keeps its list mounted and its scroll position.
    if (tracks.value.length === 0) {
      isLoading.value = true
    }

    const fetchUntilSettled = async (): Promise<void> => {
      pendingQueueRefresh.value = false
      jumpFailed.value = false

      const result = await getQueue()
      if (result.ok) {
        advanceQueueSyncTimestamp()
        applyQueueSnapshot(result.value)
        loadFailure.value = undefined
      } else {
        loadFailure.value = { error: result.error, operation: 'load' }
      }

      if (pendingQueueRefresh.value) {
        await fetchUntilSettled()
      }
    }

    activeQueueFetch.value = fetchUntilSettled().finally(() => {
      activeQueueFetch.value = null
      isLoading.value = false
    })

    await activeQueueFetch.value
  }

  const jumpToTrack = async (trackIndex: number): Promise<void> => {
    if (isJumping.value || hasPendingQueueMutationSync.value || isRestoringTrack.value) {
      return
    }

    isJumping.value = true
    jumpFailed.value = false

    const result = await apiJumpToTrack(trackIndex)
    if (result.ok) {
      if (result.value !== undefined) {
        commitQueueSnapshot(result.value)
        return
      }

      await fetchQueue()
    } else {
      jumpFailed.value = true
    }

    isJumping.value = false
  }

  const claimQueueForRestore = async (): Promise<void> => {
    if (isQueueBusy.value) {
      await until(isQueueBusy).toBe(false, { flush: 'sync' })
      await claimQueueForRestore()
      return
    }

    isRestoringTrack.value = true
  }

  const restoreTrack = async (track: RestoredTrack): Promise<void> => {
    await claimQueueForRestore()
    supersededQueue.value = { order: getQueueOrder(tracks.value), expiresAt: Infinity }

    const result = await apiRestoreToQueue(track.url, track.index)
    if (!result.ok) {
      supersededQueue.value = undefined
      toastStore.show({ message: t('queue.restoreFailed'), variant: 'error' })
      await fetchQueue()
      isRestoringTrack.value = false
      return
    }

    if (supersededQueue.value !== undefined) {
      supersededQueue.value = {
        ...supersededQueue.value,
        expiresAt: Date.now() + LATE_ECHO_WINDOW_MS,
      }
    }

    if (result.value !== undefined) {
      commitQueueSnapshot(result.value)
    } else {
      await fetchQueue()
    }

    isRestoringTrack.value = false
    lastRestoredTrack.value = track
  }

  const showRemovedToast = (url: string | undefined, index: number): void => {
    toastStore.show({
      message: t('queue.removed'),
      variant: 'info',
      ...(url !== undefined && {
        action: {
          label: t('queue.undo'),
          run: (): void => void restoreTrack({ url, index }),
        },
      }),
    })
  }

  const removeTrack = async (trackId: string, trackIndex: number): Promise<void> => {
    if (isMutatingQueue.value || hasPendingQueueMutationSync.value) {
      return
    }

    const { url } = tracks.value[trackIndex] ?? {}
    removeBusyTrackId.value = trackId
    isRemovalPending.value = true
    mutationFailure.value = undefined

    const result = await apiRemoveFromQueue(trackIndex)
    isRemovalPending.value = false
    if (result.ok) {
      if (result.value !== undefined) {
        commitQueueSnapshot(result.value)
        showRemovedToast(url, trackIndex)
        return
      }

      resetMutationState()
      showRemovedToast(url, trackIndex)
      await fetchQueue()
      return
    }

    if (!result.ok) {
      removeBusyTrackId.value = null
      mutationFailure.value = { error: result.error, operation: 'remove' }
      await fetchQueue()
    }
  }

  const reorderTrack = async (
    trackId: string,
    fromIndex: number,
    toIndex: number,
  ): Promise<void> => {
    if (isMutatingQueue.value || hasPendingQueueMutationSync.value) {
      return
    }

    const previousSnapshot = {
      tracks: tracks.value,
      radioModeActive: isRadioMode.value,
      radioBoundaryIndex: radioBoundaryIndex.value,
    }
    const optimisticTracks = reorderQueueTracks(tracks.value, fromIndex, toIndex)

    reorderBusyTrackId.value = trackId
    mutationFailure.value = undefined
    hasPendingQueueMutationSync.value = true
    applyQueueSnapshot({
      tracks: optimisticTracks,
      radioModeActive: isRadioMode.value,
      radioBoundaryIndex: deriveRadioBoundaryIndex(optimisticTracks),
    })
    reorderBusyTrackId.value = null

    const result = await apiReorderQueue(fromIndex, toIndex)
    if (result.ok) {
      if (result.value !== undefined) {
        commitQueueSnapshot(result.value)
        return
      }

      await fetchQueue()
      hasPendingQueueMutationSync.value = false
      return
    }

    if (!result.ok) {
      applyQueueSnapshot(previousSnapshot)
      hasPendingQueueMutationSync.value = false
      mutationFailure.value = { error: result.error, operation: 'reorder' }
      await fetchQueue()
    }
  }

  const setRadioMode = async (enabled: boolean): Promise<void> => {
    if (isRadioModeUpdating.value || isRestoringTrack.value) {
      return
    }

    isRadioModeUpdating.value = true
    radioModeFailure.value = undefined

    const result = await apiSetRadioMode(enabled)
    if (result.ok) {
      commitQueueSnapshot(result.value)
    } else {
      radioModeFailure.value = { error: result.error, operation: 'radioMode' }
    }

    isRadioModeUpdating.value = false
  }

  const toggleSelectMode = (): void => {
    if (isSelectMode.value) {
      isSelectMode.value = false
      selectedTrackIds.value = new Set()
    } else {
      isSelectMode.value = true
    }
  }

  const exitSelectMode = (): void => {
    isSelectMode.value = false
    selectedTrackIds.value = new Set()
  }

  const toggleTrackSelection = (trackId: string): void => {
    if (selectedTrackIds.value.has(trackId)) {
      selectedTrackIds.value = new Set([...selectedTrackIds.value].filter((id) => id !== trackId))
    } else {
      selectedTrackIds.value = new Set([...selectedTrackIds.value, trackId])
    }
  }

  const selectAllTracks = (): void => {
    selectedTrackIds.value = new Set(tracks.value.map((t) => t.id))
  }

  const clearQueue = async (): Promise<void> => {
    if (isMutatingQueue.value) {
      return
    }

    isClearingQueue.value = true
    mutationFailure.value = undefined
    exitSelectMode()

    const result = await apiClearQueue()
    if (result.ok) {
      if (result.value !== undefined) {
        commitQueueSnapshot(result.value)
      } else {
        await fetchQueue()
      }
    } else {
      mutationFailure.value = { error: result.error, operation: 'clear' }
      await fetchQueue()
    }

    isClearingQueue.value = false
  }

  const removedCountLabel = (count: number): string =>
    buildCountLabel(count, t('queue.removedCountOne'), t('queue.removedCountOther'), locale())

  const removeSelectedTracks = async (): Promise<void> => {
    if (isMutatingQueue.value || hasPendingQueueMutationSync.value) {
      return
    }

    const selectedIds = selectedTrackIds.value
    const indicesToRemove = tracks.value
      .filter((t) => selectedIds.has(t.id))
      .map((t) => t.position - 1)

    if (indicesToRemove.length === 0) {
      return
    }

    isBatchRemoving.value = true
    mutationFailure.value = undefined
    exitSelectMode()

    const result = await apiRemoveMultipleFromQueue(indicesToRemove)
    if (result.ok) {
      if (result.value !== undefined) {
        commitQueueSnapshot(result.value)
      } else {
        hasPendingQueueMutationSync.value = false
        await fetchQueue()
      }
      toastStore.show({
        message: removedCountLabel(indicesToRemove.length),
        variant: 'info',
      })
    } else {
      mutationFailure.value = { error: result.error, operation: 'removeSelected' }
      await fetchQueue()
    }

    isBatchRemoving.value = false
  }

  const { on, subscribe, onReconnect } = useWebSocket()
  subscribe()

  // WS events missed while disconnected or backgrounded are gone for good —
  // resync the full queue. The store lives for the app lifetime, so these
  // listeners are registered exactly once and need no teardown.
  onReconnect(() => {
    supersededQueue.value = undefined
    void fetchQueue()
  })

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void fetchQueue()
      }
    })
  }

  const radioUnavailableTimer = ref<ReturnType<typeof setTimeout> | null>(null)

  on('player.queue.updated', (payload) => {
    applyQueueUpdate(payload)
  })

  on('player.radio.unavailable', (payload) => {
    if (radioUnavailableTimer.value !== null) {
      clearTimeout(radioUnavailableTimer.value)
    }

    radioUnavailableMessage.value = payload.message

    radioUnavailableTimer.value = setTimeout(() => {
      radioUnavailableMessage.value = null
      radioUnavailableTimer.value = null
    }, 10_000)
  })

  on('player.radio.started', () => {
    radioUnavailableMessage.value = null
  })

  return {
    tracks,
    isLoading,
    error,
    jumpError,
    isJumping,
    removeBusyTrackId,
    reorderBusyTrackId,
    lastMutationError,
    isMutatingQueue,
    isRadioMode,
    isRadioModeUpdating,
    radioModeError,
    radioBoundaryIndex,
    radioUnavailableMessage,
    lastRestoredTrack,
    currentTrack,
    upcomingTracks,
    fetchQueue,
    jumpToTrack,
    removeTrack,
    reorderTrack,
    setRadioMode,
    isSelectMode,
    selectedTrackIds,
    isClearingQueue,
    isBatchRemoving,
    selectedCount,
    allTracksSelected,
    hasSelectedTracks,
    toggleSelectMode,
    exitSelectMode,
    toggleTrackSelection,
    selectAllTracks,
    clearQueue,
    removeSelectedTracks,
  }
})
