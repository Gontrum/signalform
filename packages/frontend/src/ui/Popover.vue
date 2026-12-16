<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { nextMenuItemIndex } from '@/domains/shared/core/menu-navigation'

// The panel needs `data-testid`/extra attrs, but the backdrop button must
// never receive them (it's a purely structural close-target) — so automatic
// attribute inheritance is disabled and `$attrs` is spread only onto the panel.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    readonly open: boolean
    readonly variant?: 'menu' | 'dialog'
    readonly panelClass?: string
    readonly ariaLabel?: string
    // On macOS/WebKit a click does not focus the trigger, so activeElement is <body>.
    readonly returnFocusTo?: HTMLElement | null
  }>(),
  { variant: 'menu', panelClass: undefined, ariaLabel: undefined, returnFocusTo: undefined },
)

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
}>()

const panel = useTemplateRef<HTMLElement>('panel')

const enabledMenuItems = (): readonly HTMLElement[] =>
  Array.from(panel.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])

const TABBABLE_SELECTOR = 'a[href], button, input, select, textarea, [tabindex]'

const tabbableItems = (): readonly HTMLElement[] =>
  Array.from(panel.value?.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR) ?? []).filter(
    (item) => item.tabIndex >= 0 && !item.matches(':disabled'),
  )

let fallbackTrigger: HTMLElement | null = null

const rememberTrigger = (): void => {
  fallbackTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
}

const focusTrigger = (): void => (props.returnFocusTo ?? fallbackTrigger)?.focus()

const focusContent = async (): Promise<void> => {
  await nextTick()
  if (props.variant === 'dialog') {
    panel.value?.focus()
    return
  }

  ;(enabledMenuItems()[0] ?? panel.value)?.focus()
}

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

const tryFocus = (item: HTMLElement): boolean => {
  item.focus()
  return document.activeElement === item
}

// Every Tab is handled, not only the wrap: Safari's native Tab skips buttons,
// so it would leave the panel from a text field that is not the last control.
const cycleFocus = (event: KeyboardEvent): void => {
  event.preventDefault()
  const items = tabbableItems()
  const ordered = event.shiftKey ? [...items].reverse() : items
  const currentIndex = ordered.findIndex((item) => item === document.activeElement)
  const candidates = [...ordered.slice(currentIndex + 1), ...ordered.slice(0, currentIndex + 1)]
  if (!candidates.some(tryFocus)) {
    panel.value?.focus()
  }
}

const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') {
    // This Escape cancels the IME composition, not the dialog.
    if (props.variant === 'dialog' && event.isComposing) {
      return
    }

    // Claimed here: an ancestor must not also react to the same Escape.
    event.stopPropagation()
    close()
    return
  }

  if (props.variant === 'dialog') {
    if (event.key === 'Tab') {
      cycleFocus(event)
    }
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

// A control that disappears while focused drops the focus to <body>, where the
// panel's own keydown listener no longer hears Tab or Escape.
const handleStrayKeydown = (event: KeyboardEvent): void => {
  if (event.target === document.body || event.target === document.documentElement) {
    handleKeydown(event)
  }
}

watch(
  () => props.open,
  async (isOpen, wasOpen, onCleanup) => {
    if (isOpen) {
      rememberTrigger()
      if (props.variant === 'dialog') {
        document.addEventListener('keydown', handleStrayKeydown, true)
        onCleanup(() => document.removeEventListener('keydown', handleStrayKeydown, true))
      }
      await focusContent()
      return
    }

    if (wasOpen) {
      focusTrigger()
    }
  },
  { immediate: true },
)
</script>

<template>
  <!-- Backdrop closes the popover on outside click -->
  <button
    v-if="open"
    type="button"
    aria-hidden="true"
    tabindex="-1"
    class="fixed inset-0 z-raised cursor-default"
    @click="close"
  />

  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -- the rule cannot resolve the bound role; both variants must handle keys: Escape, and Tab or arrow movement. -->
  <div
    v-if="open"
    ref="panel"
    v-bind="$attrs"
    :role="variant"
    tabindex="-1"
    :aria-label="ariaLabel"
    :class="[
      'z-sticky rounded-xl border border-border bg-surface-raised p-1 shadow-lg focus:outline-none',
      panelClass,
    ]"
    @keydown="handleKeydown"
  >
    <slot />
  </div>
</template>
