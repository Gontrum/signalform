<script setup lang="ts">
import { useVolumeControl } from '@/domains/playback/shell/useVolumeControl'
import { useI18nStore } from '@/app/i18nStore'

const { isLoading, currentVolume, isMuted, handleVolumeChange, handleToggleMute } =
  useVolumeControl()

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)
</script>

<template>
  <div
    class="volume-control flex items-center gap-2 px-4 py-3"
    role="group"
    :aria-label="t('nowPlaying.volumeControl')"
  >
    <!-- Mute Button -->
    <button
      type="button"
      :disabled="isLoading"
      :aria-label="isMuted ? t('nowPlaying.unmute') : t('nowPlaying.mute')"
      class="mute-button flex min-h-11 min-w-11 items-center justify-center rounded-lg border-0 transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40"
      :class="isMuted ? 'bg-error/10 hover:bg-error/15' : 'bg-transparent hover:bg-accent-tint'"
      @click="handleToggleMute"
    >
      <!-- Muted Speaker Icon 🔇 -->
      <svg
        v-if="isMuted"
        class="icon h-5 w-5 text-error"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
        />
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
        />
      </svg>

      <!-- Speaker Icon 🔊 -->
      <svg
        v-else
        class="icon h-5 w-5 text-text-muted"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
        />
      </svg>
    </button>

    <!-- Volume Slider -->
    <input
      type="range"
      min="0"
      max="100"
      :value="currentVolume ?? 50"
      :disabled="isLoading"
      :aria-label="t('nowPlaying.volumeSlider')"
      class="volume-slider box-content h-1 min-w-37.5 flex-1 cursor-pointer appearance-none rounded-sm bg-track bg-clip-content py-5 disabled:cursor-not-allowed disabled:opacity-40 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-surface [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:shadow [&::-webkit-slider-thumb]:transition-all [&::-webkit-slider-thumb]:duration-200 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-surface [&::-moz-range-thumb]:bg-accent [&::-moz-range-thumb]:shadow [&::-moz-range-thumb]:transition-all [&::-moz-range-thumb]:duration-200 hover:[&::-webkit-slider-thumb]:h-4.5 hover:[&::-webkit-slider-thumb]:w-4.5 hover:[&::-webkit-slider-thumb]:shadow-md hover:[&::-moz-range-thumb]:h-4.5 hover:[&::-moz-range-thumb]:w-4.5 hover:[&::-moz-range-thumb]:shadow-md active:[&::-webkit-slider-thumb]:bg-accent-strong active:[&::-moz-range-thumb]:bg-accent-strong"
      :style="{
        backgroundImage: `linear-gradient(to right, var(--color-accent) 0%, var(--color-accent) ${currentVolume ?? 50}%, var(--color-track) ${currentVolume ?? 50}%, var(--color-track) 100%)`,
      }"
      @input="handleVolumeChange"
    />

    <!-- Volume Percentage -->
    <span
      class="volume-display w-12 text-right text-sm text-text-muted"
      aria-hidden="true"
      style="font-variant-numeric: tabular-nums"
    >
      {{ currentVolume ?? 50 }}%
    </span>
  </div>
</template>
