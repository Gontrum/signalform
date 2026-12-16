<script setup lang="ts">
import { useTemplateRef } from 'vue'
import Popover from '@/ui/Popover.vue'
import { useI18nStore } from '@/app/i18nStore'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'

defineProps<{
  readonly isRadioMode: boolean
  readonly isRadioToggleDisabled: boolean
  readonly isMenuOpen: boolean
  readonly hasTrackActions: boolean
  readonly isSelectMode: boolean
  readonly isSelectToggleDisabled: boolean
  readonly isClearConfirmPending: boolean
  readonly isClearDisabled: boolean
}>()

const emit = defineEmits<{
  (event: 'toggle-radio-mode'): void
  (event: 'update:isMenuOpen', value: boolean): void
  (event: 'open-playlists'): void
  (event: 'toggle-select-mode'): void
  (event: 'clear-queue'): void
}>()

const menuTrigger = useTemplateRef<HTMLButtonElement>('menuTrigger')

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)
</script>

<template>
  <button
    type="button"
    role="switch"
    data-testid="radio-mode-toggle"
    class="-outline-offset-2"
    :class="ICON_BUTTON_CLASS"
    :aria-checked="isRadioMode ? 'true' : 'false'"
    :aria-label="t('queue.radioModeToggle')"
    :disabled="isRadioToggleDisabled"
    @click="emit('toggle-radio-mode')"
  >
    <span
      data-testid="radio-mode-indicator"
      class="flex h-9 w-9 items-center justify-center rounded-full transition-colors"
      :class="{ 'bg-selected text-on-selected': isRadioMode }"
    >
      <svg
        class="h-6 w-6"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="2" />
        <path d="M16.24 7.76a6 6 0 0 1 0 8.49" />
        <path d="M7.76 16.24a6 6 0 0 1 0-8.49" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        <path d="M4.93 19.07a10 10 0 0 1 0-14.14" />
      </svg>
    </span>
  </button>

  <div class="relative">
    <button
      ref="menuTrigger"
      type="button"
      data-testid="queue-menu"
      class="-outline-offset-2"
      :class="ICON_BUTTON_CLASS"
      :aria-label="t('queue.menu')"
      aria-haspopup="menu"
      :aria-expanded="isMenuOpen"
      @click="emit('update:isMenuOpen', !isMenuOpen)"
    >
      <svg class="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="1.75" />
        <circle cx="12" cy="12" r="1.75" />
        <circle cx="19" cy="12" r="1.75" />
      </svg>
    </button>

    <Popover
      :open="isMenuOpen"
      :return-focus-to="menuTrigger"
      data-testid="queue-menu-panel"
      :aria-label="t('queue.menu')"
      panel-class="absolute right-0 top-full mt-1 flex w-48 flex-col"
      @update:open="(open) => emit('update:isMenuOpen', open)"
    >
      <button
        type="button"
        role="menuitem"
        data-testid="playlists-toggle"
        class="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-left text-sm text-text-body hover:bg-surface-sunken focus-visible:bg-surface-sunken"
        @click="emit('open-playlists')"
      >
        <span>{{ t('playlists.title') }}</span>
      </button>

      <template v-if="hasTrackActions">
        <button
          type="button"
          role="menuitem"
          data-testid="queue-select-mode-toggle"
          class="flex min-h-11 items-center rounded-lg px-3 text-left text-sm text-text-body hover:bg-surface-sunken focus-visible:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="isSelectToggleDisabled"
          @click="emit('toggle-select-mode')"
        >
          {{ isSelectMode ? t('queue.cancelSelect') : t('queue.selectMode') }}
        </button>

        <button
          v-if="!isSelectMode"
          type="button"
          role="menuitem"
          data-testid="queue-clear-button"
          class="flex min-h-11 items-center rounded-lg px-3 text-left text-sm hover:bg-surface-sunken focus-visible:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-50"
          :class="isClearConfirmPending ? 'text-error-content' : 'text-text-body'"
          :disabled="isClearDisabled"
          @click="emit('clear-queue')"
        >
          {{ isClearConfirmPending ? t('queue.clearConfirm') : t('queue.clear') }}
        </button>
      </template>
    </Popover>
  </div>
</template>
