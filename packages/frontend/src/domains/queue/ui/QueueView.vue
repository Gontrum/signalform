<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { formatSeconds } from '@signalform/shared'
import PageHeader from '@/ui/PageHeader.vue'
import QualityBadge from '@/ui/QualityBadge.vue'
import Banner from '@/ui/Banner.vue'
import { useI18nStore } from '@/app/i18nStore'
import { useResponsiveLayout } from '@/app/useResponsiveLayout'
import { BUTTON_SECONDARY_CLASS, ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import QueueActions from './QueueActions.vue'
import { getQueueEntryKey, isRadioTrack as isQueueRadioTrack } from '../core/service'
import { useQueueDrag } from '../shell/useQueueDrag'
import { useQueueScrollMemory } from '../shell/useQueueScrollMemory'
import { useRestoredTrackFocus } from '../shell/useRestoredTrackFocus'
import { useQueueStore } from '../shell/useQueueStore'

const router = useRouter()
const { isPhone } = useResponsiveLayout()

// Roving-focus handler and template must agree on how to find the list. Its
// aria-label is translated, so it cannot serve as the selector any more.
const TRACK_LIST_TESTID = 'queue-track-list'

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)

const queueStore = useQueueStore()
const {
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
  isSelectMode,
  selectedTrackIds,
  isClearingQueue,
  isBatchRemoving,
  selectedCount,
  allTracksSelected,
  hasSelectedTracks,
} = storeToRefs(queueStore)

const {
  dragTrackId,
  dragOverIndex,
  isTouchDragging,
  isDragActive,
  dragOverlayStyle,
  clearDragState,
  startMouseDrag,
  startTouchDrag,
  isRowBusy,
  isDropTarget,
  getDropPosition,
  getDropIndicatorLabel,
  setScrollContainer,
  scrollBoundaryIntoView,
} = useQueueDrag({
  isJumping,
  isMutatingQueue,
  removeBusyTrackId,
  reorderBusyTrackId,
  reorderTrack: queueStore.reorderTrack,
  dropMessages: {
    before: () => t('queue.dropBefore'),
    after: () => t('queue.dropAfter'),
  },
})

const clearConfirmPending = ref(false)
const clearConfirmTimer = ref<ReturnType<typeof setTimeout> | null>(null)

const isQueueMenuOpen = ref(false)

const setQueueMenuOpen = (open: boolean): void => {
  isQueueMenuOpen.value = open
}

const closeQueueMenu = (): void => {
  isQueueMenuOpen.value = false
}

watch(isPhone, closeQueueMenu)

const handleOpenPlaylists = (): void => {
  closeQueueMenu()
  void router.push('/playlists')
}

onMounted(async () => {
  await queueStore.fetchQueue()
})

const handleJumpToTrack = (trackIndex: number): void => {
  if (isMutatingQueue.value) {
    return
  }

  void queueStore.jumpToTrack(trackIndex)
}

const handleRemoveTrack = (trackId: string, trackIndex: number): void => {
  if (isMutatingQueue.value || isJumping.value) {
    return
  }

  clearDragState()
  void queueStore.removeTrack(trackId, trackIndex)
}

const handleClearQueue = (): void => {
  if (clearConfirmPending.value) {
    if (clearConfirmTimer.value !== null) {
      clearTimeout(clearConfirmTimer.value)
      clearConfirmTimer.value = null
    }
    clearConfirmPending.value = false
    void queueStore.clearQueue()
    return
  }

  clearConfirmPending.value = true
  clearConfirmTimer.value = setTimeout(() => {
    clearConfirmPending.value = false
    clearConfirmTimer.value = null
  }, 3000)
}

const handleToggleSelectMode = (): void => {
  queueStore.toggleSelectMode()
}

const handleToggleSelectModeFromMenu = (): void => {
  handleToggleSelectMode()
  closeQueueMenu()
}

const handleClearQueueFromMenu = (): void => {
  const isConfirming = clearConfirmPending.value
  handleClearQueue()
  if (isConfirming) {
    closeQueueMenu()
  }
}

const handleToggleTrackSelection = (trackId: string): void => {
  queueStore.toggleTrackSelection(trackId)
}

const handleSelectAll = (): void => {
  if (allTracksSelected.value) {
    selectedTrackIds.value = new Set()
  } else {
    queueStore.selectAllTracks()
  }
}

const handleRemoveSelected = (): void => {
  void queueStore.removeSelectedTracks()
}

const handleRadioModeToggle = (): void => {
  void queueStore.setRadioMode(!isRadioMode.value)
}

const actionProps = computed(() => ({
  isRadioMode: isRadioMode.value,
  isRadioToggleDisabled:
    isLoading.value || isJumping.value || isMutatingQueue.value || isRadioModeUpdating.value,
  isMenuOpen: isQueueMenuOpen.value,
  hasTrackActions: tracks.value.length > 0 || isSelectMode.value,
  isSelectMode: isSelectMode.value,
  isSelectToggleDisabled: isLoading.value || isMutatingQueue.value,
  isClearConfirmPending: clearConfirmPending.value,
  isClearDisabled:
    isLoading.value || isMutatingQueue.value || isJumping.value || isClearingQueue.value,
}))

const actionListeners = {
  'toggle-radio-mode': handleRadioModeToggle,
  'update:isMenuOpen': setQueueMenuOpen,
  'open-playlists': handleOpenPlaylists,
  'toggle-select-mode': handleToggleSelectModeFromMenu,
  'clear-queue': handleClearQueueFromMenu,
}

const handleQueueItemKeydown = (event: KeyboardEvent): void => {
  if (!(event.currentTarget instanceof HTMLElement)) {
    return
  }

  const currentTarget = event.currentTarget
  const list = currentTarget.closest(`[data-testid="${TRACK_LIST_TESTID}"]`)
  const items = list
    ? Array.from(list.querySelectorAll<HTMLElement>('[data-testid="queue-track-jump"]'))
    : []
  const currentIndex = items.indexOf(currentTarget)

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    items[currentIndex + 1]?.focus()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    items[currentIndex - 1]?.focus()
  }
}

const isRadioTrack = (track: (typeof tracks.value)[number], index: number): boolean =>
  isQueueRadioTrack(track, index, radioBoundaryIndex.value)

const mutedTextClass = (track: (typeof tracks.value)[number], index: number): string =>
  track.isCurrent || isRadioTrack(track, index) || isDropTarget(index)
    ? 'text-text-muted'
    : 'text-text-faint'

const getTrackKey = (track: (typeof tracks.value)[number]): string => getQueueEntryKey(track)

// Both row actions are icon-only, so the title in the accessible name is the
// only thing telling a screen-reader user which row they are on.
const removeTrackAriaLabel = (title: string): string =>
  t('queue.removeTrack').replace('{title}', title)

const reorderTrackAriaLabel = (title: string): string =>
  t('queue.reorderTrack').replace('{title}', title)

const selectTrackAriaLabel = (title: string): string =>
  t('queue.selectTrack').replace('{title}', title)

const draggedTrack = computed(
  () => tracks.value.find((track) => getTrackKey(track) === dragTrackId.value) ?? null,
)

const dragOverlayLabel = computed<string | null>(() =>
  dragOverIndex.value !== null ? getDropIndicatorLabel(dragOverIndex.value) : null,
)

const viewRoot = ref<HTMLElement | null>(null)

const trackListEl = ref<HTMLElement | null>(null)

const setTrackList = (el: Element | ComponentPublicInstance | null): void => {
  trackListEl.value = el instanceof HTMLElement ? el : null
  setScrollContainer(el)
}

const { hasSavedPosition } = useQueueScrollMemory(
  trackListEl,
  () => !isLoading.value && tracks.value.length > 0,
)

useRestoredTrackFocus(trackListEl)

// A position carried back from the last visit is the user's own; centring the
// current track on arrival would silently overwrite it.
const hasScrolledToCurrentOnOpen = ref(hasSavedPosition)

const currentTrackKey = computed(() => {
  const currentTrack = tracks.value.find((track) => track.isCurrent)
  return currentTrack !== undefined ? getTrackKey(currentTrack) : null
})

const scrollCurrentTrackIntoView = (options: ScrollIntoViewOptions): void => {
  const element = viewRoot.value?.querySelector('[data-testid="queue-track"][data-current="true"]')
  if (element instanceof HTMLElement) {
    element.scrollIntoView?.(options)
  }
}

// isLoading is part of the source: fetchQueue applies tracks before it clears
// isLoading in a later microtask, and the track list only renders once loading
// is done — the key alone would fire while the list is still hidden.
watch([currentTrackKey, isLoading], async ([key, loading], [previousKey]) => {
  if (key === null || loading) {
    return
  }

  if (!hasScrolledToCurrentOnOpen.value) {
    hasScrolledToCurrentOnOpen.value = true
    await nextTick()
    scrollCurrentTrackIntoView({ behavior: 'instant', block: 'center' })
    return
  }

  if (key === previousKey || isDragActive.value || isSelectMode.value) {
    return
  }

  await nextTick()
  scrollCurrentTrackIntoView({ behavior: 'smooth', block: 'nearest' })
})
</script>

<template>
  <div ref="viewRoot" data-testid="queue-view" class="flex h-full min-h-0 flex-col bg-surface">
    <PageHeader v-if="isPhone" :title="t('queue.title')">
      <template #trailing>
        <QueueActions v-bind="actionProps" v-on="actionListeners" />
      </template>
    </PageHeader>
    <h1 v-else class="sr-only">{{ t('queue.title') }}</h1>

    <div class="flex min-h-0 flex-1 flex-col px-4 sm:px-6 sm:pt-4">
      <div
        v-if="!isPhone"
        data-testid="queue-list-header"
        class="mb-2 flex items-center justify-end gap-0.5"
      >
        <QueueActions v-bind="actionProps" v-on="actionListeners" />
      </div>

      <Banner
        v-if="radioUnavailableMessage"
        data-testid="radio-unavailable-banner"
        variant="warning"
        class="mx-4 mb-3"
      >
        {{ radioUnavailableMessage }}
      </Banner>

      <Banner
        v-if="radioModeError"
        data-testid="radio-mode-error"
        variant="error"
        class="mx-4 mb-3"
      >
        {{ radioModeError }}
      </Banner>

      <Banner
        v-if="jumpError"
        data-testid="queue-jump-error"
        variant="error"
        class="mb-3 text-center"
      >
        {{ jumpError }}
      </Banner>

      <Banner
        v-if="lastMutationError"
        data-testid="queue-mutation-error"
        variant="error"
        class="mb-3 text-center"
      >
        {{ lastMutationError }}
      </Banner>

      <div
        v-if="isDragActive"
        data-testid="queue-drag-state"
        class="mb-3 rounded border border-accent-border bg-accent-tint px-4 py-2 text-center text-sm text-accent-strong"
      >
        {{ t('queue.dragHint') }}
      </div>

      <div
        v-if="isLoading"
        data-testid="queue-loading"
        class="flex items-center justify-center py-12 text-text-faint"
      >
        {{ t('queue.loading') }}
      </div>

      <div v-else-if="error" data-testid="queue-error" class="py-12 text-center text-error-content">
        {{ error }}
      </div>

      <div
        v-else-if="tracks.length === 0"
        data-testid="queue-empty"
        class="flex items-center justify-center py-12 text-text-faint"
      >
        {{ t('queue.empty') }}
      </div>

      <template v-if="!isLoading && !error && tracks.length > 0">
        <div
          v-if="isSelectMode"
          data-testid="queue-select-all"
          class="mb-1 flex items-center gap-3 rounded-lg border border-border-subtle bg-canvas px-4 py-2"
        >
          <input
            type="checkbox"
            :checked="allTracksSelected"
            class="h-4 w-4 cursor-pointer rounded border-border-strong text-accent-marker accent-accent-marker"
            :aria-label="t('queue.selectAll')"
            @change="handleSelectAll"
          />
          <span class="text-sm text-text-secondary">{{ t('queue.selectAll') }}</span>
          <span class="ml-auto text-xs text-text-faint"
            >{{ selectedCount }} / {{ tracks.length }}</span
          >
        </div>

        <ul
          :ref="setTrackList"
          :class="[
            'min-h-0 flex-1 overflow-y-auto divide-y divide-border-subtle overscroll-contain pr-1 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-4',
            isJumping ? 'pointer-events-none opacity-60' : '',
          ]"
          :data-testid="TRACK_LIST_TESTID"
          :aria-label="t('queue.trackListLabel')"
        >
          <template v-for="(track, index) in tracks" :key="getTrackKey(track)">
            <li
              v-if="radioBoundaryIndex !== null && index === radioBoundaryIndex"
              :ref="scrollBoundaryIntoView"
              role="separator"
              :aria-label="t('queue.radioBoundaryLabel')"
              data-testid="radio-boundary"
              class="flex select-none items-center gap-3 border-t-2 border-dashed border-accent-border-hover bg-accent-tint/20 px-4 py-2"
            >
              <span class="text-xs font-medium tracking-wide text-accent">{{
                t('queue.radioModeSeparator')
              }}</span>
            </li>

            <li
              data-testid="queue-track"
              :data-track-index="index"
              :data-track-id="track.id"
              :data-track-key="getTrackKey(track)"
              :data-current="track.isCurrent ? 'true' : 'false'"
              :data-dragging="dragTrackId === getTrackKey(track) ? 'true' : 'false'"
              :data-drop-target="isDropTarget(index) ? 'true' : 'false'"
              :data-busy="isRowBusy(getTrackKey(track)) ? 'true' : 'false'"
              :class="[
                'relative scroll-mt-24 px-4 py-2 transition-colors',
                track.isCurrent
                  ? 'border-l-4 border-accent-marker ring-1 ring-inset ring-accent-marker/10'
                  : '',
                track.isCurrent || isDropTarget(index)
                  ? 'bg-accent-tint'
                  : isRadioTrack(track, index)
                    ? 'bg-accent-tint-strong/60'
                    : '',
                dragTrackId === getTrackKey(track) ? 'scale-[0.985] opacity-35' : '',
                isRowBusy(getTrackKey(track)) ? 'opacity-60' : '',
              ]"
            >
              <div
                v-if="getDropPosition(index) === 'before'"
                data-testid="queue-drop-line-before"
                class="absolute inset-x-3 top-0 z-raised h-1 rounded-full bg-accent-marker ring-2 ring-accent-tint-strong"
              />
              <div
                v-if="getDropPosition(index) === 'after'"
                data-testid="queue-drop-line-after"
                class="absolute inset-x-3 bottom-0 z-raised h-1 rounded-full bg-accent-marker ring-2 ring-accent-tint-strong"
              />

              <div class="flex items-center gap-x-3">
                <button
                  v-if="!isSelectMode"
                  type="button"
                  data-testid="queue-track-reorder"
                  class="touch-none select-none -outline-offset-2"
                  :class="ICON_BUTTON_CLASS"
                  :disabled="isMutatingQueue || isJumping"
                  :aria-label="reorderTrackAriaLabel(track.title)"
                  @mousedown="startMouseDrag($event, getTrackKey(track), index)"
                  @touchstart="startTouchDrag($event, getTrackKey(track), index)"
                >
                  <span aria-hidden="true">↕</span>
                </button>
                <label
                  v-else
                  class="flex min-h-11 min-w-11 cursor-pointer items-center justify-center"
                >
                  <input
                    type="checkbox"
                    :checked="selectedTrackIds.has(track.id)"
                    :aria-label="selectTrackAriaLabel(track.title)"
                    class="h-4 w-4 cursor-pointer rounded border-border-strong accent-accent-marker"
                    @change="handleToggleTrackSelection(track.id)"
                    @click.stop
                  />
                </label>

                <span
                  data-testid="queue-track-position"
                  :class="[
                    'hidden w-6 shrink-0 text-right text-xs sm:block',
                    mutedTextClass(track, index),
                  ]"
                >
                  {{ track.position }}
                </span>

                <button
                  type="button"
                  data-testid="queue-track-jump"
                  :class="[
                    'min-h-10 min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left -outline-offset-2',
                    isRowBusy(getTrackKey(track)) || isMutatingQueue
                      ? 'cursor-not-allowed opacity-70'
                      : track.isCurrent
                        ? 'hover:bg-accent-tint-strong'
                        : 'hover:bg-surface-hover',
                  ]"
                  :aria-current="track.isCurrent ? 'true' : undefined"
                  :disabled="isRowBusy(getTrackKey(track)) || isMutatingQueue"
                  @click="
                    isSelectMode
                      ? handleToggleTrackSelection(track.id)
                      : handleJumpToTrack(track.position - 1)
                  "
                  @keydown="handleQueueItemKeydown"
                >
                  <div class="min-w-0">
                    <p
                      class="truncate text-[15px] font-medium"
                      :class="track.isCurrent ? 'text-accent-strong' : 'text-text'"
                    >
                      {{ track.title }}
                    </p>
                    <span v-if="track.isCurrent" data-testid="queue-current-label" class="sr-only">
                      {{ t('queue.nowPlayingLabel') }}
                    </span>

                    <p
                      :class="[
                        'mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-xs',
                        mutedTextClass(track, index),
                      ]"
                    >
                      <span v-if="track.source || track.audioQuality" class="hidden sm:contents">
                        <QualityBadge
                          :source="track.source ?? 'unknown'"
                          :quality="track.audioQuality"
                        />
                      </span>
                      <span class="truncate"
                        >{{ track.artist }} · {{ formatSeconds(track.duration) }}</span
                      >
                    </p>
                  </div>
                </button>

                <button
                  v-if="!isSelectMode"
                  type="button"
                  data-testid="queue-track-remove"
                  class="-outline-offset-2"
                  :class="ICON_BUTTON_CLASS"
                  :disabled="isMutatingQueue || isJumping"
                  :aria-label="removeTrackAriaLabel(track.title)"
                  @click="handleRemoveTrack(getTrackKey(track), track.position - 1)"
                >
                  <span aria-hidden="true">✕</span>
                </button>
                <div v-else class="w-11 shrink-0" />
              </div>

              <div
                v-if="isRowBusy(getTrackKey(track))"
                data-testid="queue-track-busy"
                class="mt-2 text-xs text-text-faint"
              >
                {{ t('queue.updating') }}
              </div>
              <div
                v-else-if="
                  dragTrackId === getTrackKey(track) || (isTouchDragging && isDropTarget(index))
                "
                data-testid="queue-track-drag-status"
                class="mt-2 text-xs text-accent-strong"
              >
                {{
                  dragTrackId === getTrackKey(track)
                    ? t('queue.dragging')
                    : getDropIndicatorLabel(index)
                }}
              </div>

              <span
                v-if="track.isCurrent"
                data-testid="current-track"
                class="sr-only"
                aria-hidden="true"
              />
            </li>
          </template>
        </ul>
      </template>
    </div>

    <div
      v-if="dragOverlayStyle && draggedTrack"
      data-testid="queue-drag-overlay"
      class="pointer-events-none fixed z-overlay hidden max-w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-accent-border bg-surface-raised/95 px-4 py-3 shadow-xl backdrop-blur sm:block"
      :style="dragOverlayStyle"
    >
      <p class="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
        {{ t('queue.dragOverlay') }}
      </p>
      <p class="truncate text-sm font-semibold text-text">
        {{ draggedTrack.title }}
      </p>
      <p class="truncate text-xs text-text-faint">{{ draggedTrack.artist }}</p>
      <p
        v-if="dragOverlayLabel"
        data-testid="queue-drag-overlay-label"
        class="mt-1 truncate text-xs font-medium text-accent-strong"
      >
        {{ dragOverlayLabel }}
      </p>
    </div>

    <div data-testid="queue-drop-live-region" aria-live="polite" class="sr-only">
      {{ dragOverlayLabel ?? '' }}
    </div>

    <div
      v-if="isSelectMode"
      data-testid="queue-select-action-bar"
      class="flex-shrink-0 border-t border-border bg-surface px-4 py-3 sm:px-6 sm:pb-3"
    >
      <div class="flex items-center justify-between gap-3">
        <button
          type="button"
          class="-outline-offset-2"
          :class="BUTTON_SECONDARY_CLASS"
          @click="handleToggleSelectMode"
        >
          {{ t('queue.cancelSelect') }}
        </button>
        <button
          type="button"
          data-testid="queue-remove-selected-button"
          class="-outline-offset-2"
          :class="BUTTON_SECONDARY_CLASS"
          :disabled="!hasSelectedTracks || isBatchRemoving"
          @click="handleRemoveSelected"
        >
          {{ t('queue.removeSelected')
          }}<span v-if="selectedCount > 0"> ({{ selectedCount }})</span>
        </button>
      </div>
    </div>
  </div>
</template>
