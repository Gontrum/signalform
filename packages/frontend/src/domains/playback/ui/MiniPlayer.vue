<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18nStore } from '@/app/i18nStore'
import { usePhonePlaybackShortcut } from '@/domains/playback/shell/usePhonePlaybackShortcut'
import { usePlaybackControls } from '@/domains/playback/shell/usePlaybackControls'

const router = useRouter()
const i18nStore = useI18nStore()
const { playbackStore, hasQueuedTracks, shouldShowPhonePlaybackShortcut } =
  usePhonePlaybackShortcut()
const { canSkipNext, handlePlayPause, handleNext } = usePlaybackControls()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)

const navigateToNowPlaying = (): void => {
  void router.push('/now-playing')
}

const hasCoverFailed = ref(false)

watch([() => playbackStore.currentTrack?.id, () => playbackStore.currentTrack?.coverArtUrl], () => {
  hasCoverFailed.value = false
})
</script>

<template>
  <div
    v-if="shouldShowPhonePlaybackShortcut"
    data-testid="mini-player-bar"
    class="flex w-full flex-shrink-0 items-stretch border-t border-neutral-200 bg-white"
  >
    <button
      data-testid="mini-player"
      type="button"
      class="flex min-h-15 min-w-0 flex-1 items-center gap-3 bg-transparent px-4 py-2 text-left -outline-offset-2 hover:bg-neutral-50"
      @click="navigateToNowPlaying"
      @keydown.space.prevent="navigateToNowPlaying"
    >
      <img
        v-if="playbackStore.currentTrack?.coverArtUrl && !hasCoverFailed"
        data-testid="mini-player-cover"
        :src="playbackStore.currentTrack.coverArtUrl"
        alt=""
        class="h-10 w-10 flex-shrink-0 rounded object-cover"
        @error="hasCoverFailed = true"
      />

      <!-- Track info -->
      <div class="min-w-0 flex-1">
        <span v-if="playbackStore.hasCurrentTrack" class="sr-only">{{
          playbackStore.isCurrentlyPlaying
            ? t('nowPlaying.playingBadge')
            : t('nowPlaying.pausedBadge')
        }}</span>
        <p data-testid="mini-player-title" class="truncate text-sm font-medium text-neutral-900">
          {{ playbackStore.currentTrack?.title ?? t('nav.queue') }}
        </p>
        <p
          v-if="playbackStore.error"
          data-testid="mini-player-error"
          class="truncate text-xs text-error-content"
        >
          {{ playbackStore.error }}
        </p>
        <p v-else data-testid="mini-player-artist" class="truncate text-xs text-neutral-500">
          {{
            playbackStore.currentTrack?.artist ??
            (hasQueuedTracks ? t('nowPlaying.viewFullQueue') : t('nowPlaying.queueEmpty'))
          }}
        </p>
      </div>
    </button>

    <!-- Play/Pause toggle -->
    <button
      data-testid="mini-player-playpause"
      type="button"
      class="flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center bg-transparent px-2 -outline-offset-2 hover:bg-neutral-50"
      :aria-label="playbackStore.isCurrentlyPlaying ? t('nowPlaying.pause') : t('nowPlaying.play')"
      @click="handlePlayPause"
    >
      <svg
        v-if="playbackStore.isCurrentlyPlaying"
        class="h-6 w-6 text-accent-600"
        fill="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <!-- Pause icon -->
        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
      </svg>
      <svg
        v-else
        class="h-6 w-6 text-accent-600"
        fill="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <!-- Play icon -->
        <path d="M8 5v14l11-7z" />
      </svg>
    </button>

    <button
      data-testid="mini-player-next"
      type="button"
      class="flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center bg-transparent pl-2 pr-4 -outline-offset-2 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
      :disabled="!canSkipNext"
      :aria-label="t('nowPlaying.skipNext')"
      @click="handleNext"
    >
      <svg
        class="h-6 w-6 text-accent-600"
        fill="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M6 18l8.5-6L6 6v12zm10-12v12h2V6h-2z" />
      </svg>
    </button>

    <p data-testid="mini-player-alert" role="alert" class="sr-only">{{ playbackStore.error }}</p>
  </div>
</template>
