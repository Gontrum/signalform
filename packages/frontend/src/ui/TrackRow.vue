<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatSeconds, type AudioQuality } from '@signalform/shared'
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import LoadingSpinner from '@/ui/LoadingSpinner.vue'
import QualityBadge from '@/ui/QualityBadge.vue'

const props = withDefaults(
  defineProps<{
    readonly title: string
    readonly artist?: string
    readonly album?: string
    readonly coverArtUrl?: string
    readonly trackNumber?: number
    readonly source?: 'local' | 'qobuz' | 'tidal' | 'unknown'
    readonly quality?: AudioQuality
    readonly note?: string
    readonly durationSeconds?: number
    readonly currentState?: 'playing' | 'paused'
    readonly queueState?: 'idle' | 'success' | 'error'
    readonly pending?: boolean
    readonly disabled?: boolean
  }>(),
  {
    artist: '',
    album: '',
    coverArtUrl: undefined,
    trackNumber: undefined,
    source: 'unknown',
    quality: undefined,
    note: '',
    durationSeconds: 0,
    currentState: undefined,
    queueState: 'idle',
  },
)

const emit = defineEmits<{
  play: []
  pause: []
  'add-to-queue': []
}>()

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const failedCoverUrl = ref<string>()

const isCurrent = computed((): boolean => props.currentState !== undefined)
const isPlaying = computed((): boolean => props.currentState === 'playing')
const hasBadge = computed((): boolean => props.source !== 'unknown' || props.quality !== undefined)
const hasDuration = computed((): boolean => props.durationSeconds > 0)

const actionLabel = computed((): string =>
  t(isPlaying.value ? 'nowPlaying.pause' : 'nowPlaying.play'),
)

// A replacer function, because a replacement string would turn "Ca$$h" into "Ca$h".
const queueLabel = computed((): string =>
  t('home.addTrackToQueue').replace('{title}', () => props.title),
)

const handleRowClick = (): void => {
  if (isPlaying.value) {
    emit('pause')
  } else {
    emit('play')
  }
}
</script>

<template>
  <div
    data-testid="track-row"
    :class="[
      'flex items-center gap-1 rounded-lg border-l-4 pr-1',
      isCurrent
        ? 'border-accent-500 bg-accent-50 ring-1 ring-inset ring-accent-500/10'
        : 'border-transparent',
    ]"
  >
    <button
      type="button"
      data-testid="track-row-play"
      :class="[
        'relative flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors -outline-offset-2 active:opacity-50 disabled:cursor-not-allowed disabled:opacity-50',
        isCurrent ? 'enabled:hover:bg-accent-100' : 'enabled:hover:bg-neutral-50',
      ]"
      :disabled="disabled"
      :aria-current="isCurrent ? 'true' : undefined"
      :aria-busy="pending ? 'true' : undefined"
      @click="handleRowClick"
    >
      <span data-testid="track-row-action" class="sr-only">{{ actionLabel }}</span>
      <span
        v-if="coverArtUrl"
        data-testid="track-row-cover"
        class="h-10 w-10 shrink-0 overflow-hidden rounded bg-neutral-200"
      >
        <img
          v-if="coverArtUrl !== failedCoverUrl"
          :src="coverArtUrl"
          alt=""
          loading="lazy"
          class="h-full w-full object-cover"
          @error="failedCoverUrl = coverArtUrl"
        />
      </span>
      <span
        v-else-if="trackNumber !== undefined"
        data-testid="track-row-number"
        class="w-6 shrink-0 text-right text-sm tabular-nums text-neutral-600"
      >
        {{ trackNumber }}
      </span>

      <span class="min-w-0 flex-1">
        <span
          data-testid="track-row-title"
          :class="[
            'block truncate text-sm font-medium',
            isCurrent ? 'text-accent-700' : 'text-neutral-900',
          ]"
        >
          {{ title }}
        </span>
        <span
          v-if="artist || album || hasBadge"
          data-testid="track-row-details"
          class="mt-0.5 flex min-w-0 items-center gap-1.5"
        >
          <span
            v-if="artist || album"
            data-testid="track-row-subline"
            class="min-w-0 truncate text-xs text-neutral-600"
          >
            {{ artist }}{{ artist && album ? ' · ' : '' }}{{ album }}
          </span>
          <QualityBadge v-if="hasBadge" class="shrink-0" :source="source" :quality="quality" />
        </span>
        <span
          v-if="note"
          data-testid="track-row-note"
          class="mt-0.5 block text-xs text-neutral-600"
        >
          {{ note }}
        </span>
      </span>

      <span
        v-if="hasDuration || pending"
        class="relative flex shrink-0 items-center justify-center text-xs tabular-nums text-neutral-600"
      >
        <span v-if="hasDuration" data-testid="track-row-duration" :class="{ 'opacity-0': pending }">
          {{ formatSeconds(durationSeconds) }}
        </span>
        <LoadingSpinner
          v-if="pending"
          data-testid="track-row-pending"
          size="sm"
          :announce="false"
          :class="{ 'absolute inset-0 m-auto': hasDuration }"
        />
      </span>
    </button>

    <button
      type="button"
      data-testid="track-row-add-to-queue"
      :class="[ICON_BUTTON_CLASS, 'shrink-0 -outline-offset-2']"
      :disabled="disabled"
      :aria-label="queueLabel"
      @click="emit('add-to-queue')"
    >
      <svg
        v-if="queueState === 'success'"
        data-testid="track-row-queue-success"
        class="h-4 w-4 text-success"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
      </svg>
      <svg
        v-else-if="queueState === 'error'"
        data-testid="track-row-queue-error"
        class="h-4 w-4 text-error"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M6 18L18 6M6 6l12 12"
        />
      </svg>
      <svg
        v-else
        data-testid="track-row-queue-idle"
        class="h-4 w-4"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
      </svg>
    </button>
  </div>
</template>
