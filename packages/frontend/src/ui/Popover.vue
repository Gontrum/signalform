<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { nextMenuItemIndex } from '@/domains/shared/core/menu-navigation'

// The panel needs `data-testid`/extra attrs, but the backdrop button must
// never receive them (it's a purely structural close-target) — so automatic
// attribute inheritance is disabled and `$attrs` is spread only onto the panel.
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  readonly open: boolean
  readonly panelClass?: string
  readonly ariaLabel?: string
  // On macOS/WebKit a click does not focus the trigger, so activeElement is <body>.
  readonly returnFocusTo?: HTMLElement | null
}>()

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
}>()

const panel = useTemplateRef<HTMLElement>('panel')

const enabledMenuItems = (): readonly HTMLElement[] =>
  Array.from(panel.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])

let fallbackTrigger: HTMLElement | null = null

const rememberTrigger = (): void => {
  fallbackTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
}

const focusTrigger = (): void => (props.returnFocusTo ?? fallbackTrigger)?.focus()

const focusMenu = async (): Promise<void> => {
  await nextTick()
  ;(enabledMenuItems()[0] ?? panel.value)?.focus()
}

watch(
  () => props.open,
  async (isOpen, wasOpen) => {
    if (isOpen) {
      rememberTrigger()
      await focusMenu()
      return
    }

    if (wasOpen) {
      focusTrigger()
    }
  },
  { immediate: true },
)

const close = (): void => emit('update:open', false)

const moveFocus = (event: KeyboardEvent): void => {
  const items = enabledMenuItems()
  const currentIndex = items.findIndex((item) => item === document.activeElement)
  const nextIndex = nextMenuItemIndex(event.key, currentIndex, items.length)
  if (nextIndex === undefined) {
    return
  }

  event.preventDefault()
  items[nextIndex]?.focus()
}

const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') {
    // Claimed here: an ancestor must not also react to the same Escape.
    event.stopPropagation()
    close()
    return
  }

  if (event.key === 'Tab') {
    // Not prevented: the browser then tabs on from the trigger.
    focusTrigger()
    close()
    return
  }

  moveFocus(event)
}
</script>

<template>
  <!-- Backdrop closes the menu on outside click -->
  <button
    v-if="open"
    type="button"
    aria-hidden="true"
    tabindex="-1"
    class="fixed inset-0 z-raised cursor-default"
    @click="close"
  />

  <div
    v-if="open"
    ref="panel"
    v-bind="$attrs"
    role="menu"
    tabindex="-1"
    :aria-label="ariaLabel"
    :class="[
      'z-sticky rounded-xl border border-neutral-200 bg-white p-1 shadow-lg focus:outline-none',
      panelClass,
    ]"
    @keydown="handleKeydown"
  >
    <slot />
  </div>
</template>
