<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18nStore } from '@/app/i18nStore'
import { menuPosition } from '@/domains/shared/core/menu-position'
import type { MessageKey } from '@/i18n'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import { MENU_ITEM_CLASS } from '@/platform/ui/menu'
import Popover from '@/ui/Popover.vue'

defineOptions({ inheritAttrs: false })

const MENU_WIDTH_PX = 240
const VIEWPORT_MARGIN_PX = 8

const props = withDefaults(
  defineProps<{
    readonly title: string
    readonly label?: string
    readonly triggerClass?: string
    readonly queueState?: 'idle' | 'success' | 'error'
    readonly disabled?: boolean
    readonly offersPlayOnly?: boolean
  }>(),
  { label: undefined, triggerClass: ICON_BUTTON_CLASS, queueState: 'idle' },
)

const emit = defineEmits<{
  'play-next': []
  'add-to-queue': []
  'play-only': []
}>()

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const panelStyle = ref<Readonly<Record<string, string>>>()
const isOpen = computed((): boolean => panelStyle.value !== undefined)

// A replacer function, because a replacement string would turn "Ca$$h" into "Ca$h".
const accessibleName = computed(
  (): string => props.label ?? t('queue.moreOptions').replace('{title}', () => props.title),
)

const open = (): void => {
  if (trigger.value === null) {
    return
  }

  // Not innerHeight: iOS shrinks it with the keyboard, which leaves fixed elements in place.
  const { clientWidth: width, clientHeight: height } = document.documentElement
  const { left, top, bottom } = menuPosition(
    trigger.value.getBoundingClientRect(),
    { width, height },
    MENU_WIDTH_PX,
  )
  panelStyle.value = {
    width: `${MENU_WIDTH_PX}px`,
    maxHeight: `${height - (top ?? bottom) - VIEWPORT_MARGIN_PX}px`,
    left: `${left}px`,
    ...(top === undefined ? { bottom: `${bottom}px` } : { top: `${top}px` }),
  }
}

// Popover is unmounted, not closed, so it cannot return the focus itself.
const close = (): void => {
  trigger.value?.focus()
  panelStyle.value = undefined
}

useEventListener(() => (isOpen.value ? window : undefined), 'resize', close)

const playNext = (): void => {
  close()
  emit('play-next')
}

const addToQueue = (): void => {
  close()
  emit('add-to-queue')
}

const playOnly = (): void => {
  close()
  emit('play-only')
}
</script>

<template>
  <button
    ref="trigger"
    type="button"
    v-bind="$attrs"
    :class="triggerClass"
    :disabled="disabled"
    :aria-label="accessibleName"
    aria-haspopup="menu"
    :aria-expanded="isOpen"
    @click.stop="open"
    @keydown.enter.stop
    @keydown.space.stop
  >
    <svg
      v-if="queueState === 'success'"
      data-testid="queue-menu-success"
      class="h-5 w-5 text-success"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
    </svg>
    <svg
      v-else-if="queueState === 'error'"
      data-testid="queue-menu-error"
      class="h-5 w-5 text-error"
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
      data-testid="queue-menu-dots"
      class="h-5 w-5"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
    <slot />
  </button>

  <Teleport to="body">
    <!-- Own stacking context, so that the backdrop also covers the sticky bars of the app. -->
    <div v-if="isOpen" class="relative z-overlay">
      <Popover
        open
        :return-focus-to="trigger"
        data-testid="queue-menu-items"
        :aria-label="accessibleName"
        panel-class="fixed flex flex-col overflow-y-auto overscroll-contain"
        :style="panelStyle"
        @update:open="close"
      >
        <button
          type="button"
          role="menuitem"
          data-testid="queue-menu-play-next"
          :class="[MENU_ITEM_CLASS, 'shrink-0 text-text-body']"
          @click="playNext"
        >
          {{ t('queue.playNext') }}
        </button>
        <button
          type="button"
          role="menuitem"
          data-testid="queue-menu-add-to-end"
          :class="[MENU_ITEM_CLASS, 'shrink-0 text-text-body']"
          @click="addToQueue"
        >
          {{ t('queue.addToEnd') }}
        </button>
        <button
          v-if="offersPlayOnly"
          type="button"
          role="menuitem"
          data-testid="queue-menu-play-only"
          :class="[MENU_ITEM_CLASS, 'shrink-0 text-text-body']"
          @click="playOnly"
        >
          {{ t('queue.playOnly') }}
        </button>
      </Popover>
    </div>
  </Teleport>
</template>
