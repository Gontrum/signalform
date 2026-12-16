<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import Banner from '@/ui/Banner.vue'

const playbackStore = usePlaybackStore()
const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)
</script>

<template>
  <Banner data-testid="playback-error" variant="error" compact class="w-full max-w-sm text-left">
    {{ playbackStore.error }}
    <template #action>
      <button
        type="button"
        class="min-h-11 min-w-11 whitespace-nowrap px-2 text-xs font-medium text-error-content underline"
        @click="playbackStore.clearError"
      >
        {{ t('nowPlaying.dismissError') }}
      </button>
    </template>
  </Banner>
</template>
