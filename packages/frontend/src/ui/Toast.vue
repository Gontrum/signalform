<script setup lang="ts">
import { computed, ref, watch } from 'vue'

defineProps<{
  readonly message: string
  readonly variant: 'info' | 'error'
  readonly actionLabel?: string
}>()

const emit = defineEmits<{
  action: []
  hold: []
  release: []
}>()

// Bound to pointer events: after a tap, touch browsers fire mouseenter without a mouseleave.
const isHovered = ref(false)
const hasFocus = ref(false)
const isHeld = computed((): boolean => isHovered.value || hasFocus.value)

watch(isHeld, (held) => {
  if (held) {
    emit('hold')
  } else {
    emit('release')
  }
})
</script>

<template>
  <div
    data-testid="toast"
    class="flex min-h-12 w-full items-center gap-3 rounded-xl bg-selected px-4 text-sm font-medium text-on-selected shadow-lg transition duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none md:w-auto md:max-w-md"
    :class="actionLabel ? 'pointer-events-auto' : 'pointer-events-none'"
    @pointerenter="isHovered = true"
    @pointerleave="isHovered = false"
    @focusin="hasFocus = true"
    @focusout="hasFocus = false"
  >
    <svg
      v-if="variant === 'error'"
      data-testid="toast-error-icon"
      class="h-5 w-5 shrink-0 text-error"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
    <p data-testid="toast-message" class="my-3 line-clamp-2 min-w-0 flex-1 wrap-anywhere">
      {{ message }}
    </p>
    <button
      v-if="actionLabel"
      type="button"
      data-testid="toast-action"
      class="-mr-2 min-h-11 min-w-11 shrink-0 rounded-lg px-2 underline outline-on-selected -outline-offset-2"
      @click="emit('action')"
    >
      {{ actionLabel }}
    </button>
  </div>
</template>
