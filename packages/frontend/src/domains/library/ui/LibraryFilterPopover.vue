<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import Popover from '@/ui/Popover.vue'
import { useI18nStore } from '@/app/i18nStore'

const props = defineProps<{
  readonly open: boolean
  readonly anchor: HTMLElement | null
  readonly returnFocusTo: HTMLElement | null
}>()

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
}>()

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)

const ANCHOR_AND_WINDOW_GAP_PX = 16
// Below this the pane behind scrolls instead of the popover shrinking further.
const MIN_HEIGHT_PX = 240

const maxHeight = ref(MIN_HEIGHT_PX)

// Measured, not a constant: a wrapped controls row, the scan status and the
// adjusted message all move the lower edge of the anchor.
const fitBelowAnchor = (): void => {
  if (props.open && props.anchor !== null) {
    const spaceBelow = window.innerHeight - props.anchor.getBoundingClientRect().bottom
    maxHeight.value = Math.max(MIN_HEIGHT_PX, Math.floor(spaceBelow) - ANCHOR_AND_WINDOW_GAP_PX)
  }
}

watch(() => props.open, fitBelowAnchor)
useEventListener(window, 'resize', fitBelowAnchor)
// The parent too: content above the anchor moves it without resizing it.
useResizeObserver(
  computed(() => [props.anchor, props.anchor?.parentElement]),
  fitBelowAnchor,
)
</script>

<template>
  <Popover
    :open="open"
    variant="dialog"
    data-testid="filter-popover"
    :aria-label="t('library.filterSheetTitle')"
    :return-focus-to="returnFocusTo"
    panel-class="absolute inset-x-0 top-full mt-2 overflow-y-auto overscroll-contain p-4"
    :style="{ maxHeight: `${maxHeight}px` }"
    @update:open="(value) => emit('update:open', value)"
  >
    <slot />
  </Popover>
</template>
