<script setup lang="ts">
import { computed } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'

const props = defineProps<{
  readonly isScanning: boolean
  readonly hasTooltip?: boolean
}>()

const emit = defineEmits<{
  (event: 'rescan'): void
}>()

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)

const label = computed(() =>
  props.isScanning ? t('library.rescanAriaScanning') : t('library.rescanAriaIdle'),
)
</script>

<template>
  <button
    type="button"
    data-testid="rescan-library-button"
    :disabled="isScanning"
    :class="ICON_BUTTON_CLASS"
    :aria-label="label"
    :title="hasTooltip ? label : undefined"
    @click="emit('rescan')"
  >
    <svg
      :class="[
        'h-5 w-5',
        isScanning ? 'animate-spin motion-reduce:animate-[spin_1.5s_linear_infinite]' : '',
      ]"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
      />
    </svg>
  </button>
</template>
