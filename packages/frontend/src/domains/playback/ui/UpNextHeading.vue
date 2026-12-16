<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'

defineProps<{
  readonly buttonTestid: string
}>()

const emit = defineEmits<{
  (event: 'open'): void
}>()

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)
</script>

<template>
  <h3>
    <button
      type="button"
      :data-testid="buttonTestid"
      class="flex min-h-11 w-full items-center justify-between gap-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-600 hover:text-neutral-900 focus:text-neutral-900"
      @click="emit('open')"
    >
      <span>
        {{ t('nowPlaying.upNext') }}
        <span class="sr-only">{{ t('nowPlaying.viewFullQueue') }}</span>
      </span>
      <svg
        class="h-5 w-5 flex-shrink-0"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
      </svg>
    </button>
  </h3>
</template>
