<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import { hasOwnListenBrainzAccount, type ProfileDraft, type UserSummary } from '../core/service'

const props = defineProps<{
  readonly user: UserSummary
  readonly isSelected: boolean
  readonly hasMultipleProfiles: boolean
  readonly saved: boolean
}>()

const emit = defineEmits<{
  (event: 'save', draft: ProfileDraft): void
  (event: 'clear-token'): void
  (event: 'delete'): void
  (event: 'select'): void
}>()

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const name = ref(props.user.name)
const listenBrainzUsername = ref(props.user.listenBrainzUsername ?? '')
const listenBrainzToken = ref('')

// Store reloads replace every user object; only this card's own saved values may reset its draft.
watch(
  [
    () => props.user.id,
    () => props.user.name,
    () => props.user.listenBrainzUsername,
    () => props.user.hasListenBrainzToken,
  ],
  () => {
    name.value = props.user.name
    listenBrainzUsername.value = props.user.listenBrainzUsername ?? ''
    listenBrainzToken.value = ''
  },
)

watch(
  () => props.saved,
  (saved) => {
    if (saved) {
      listenBrainzToken.value = ''
    }
  },
)

const hasOwnAccount = computed(() => hasOwnListenBrainzAccount(props.user))

const submit = (): void => {
  emit('save', {
    name: name.value,
    listenBrainzUsername: listenBrainzUsername.value,
    listenBrainzToken: listenBrainzToken.value,
  })
}

const pendingDelete = ref(false)
const pendingDeleteTimer = { current: undefined as ReturnType<typeof setTimeout> | undefined }

const stopPendingDelete = (): void => {
  if (pendingDeleteTimer.current !== undefined) {
    clearTimeout(pendingDeleteTimer.current)
    pendingDeleteTimer.current = undefined
  }
  pendingDelete.value = false
}

const handleDelete = (): void => {
  if (pendingDelete.value) {
    stopPendingDelete()
    emit('delete')
    return
  }
  pendingDelete.value = true
  pendingDeleteTimer.current = setTimeout(stopPendingDelete, 3000)
}

onBeforeUnmount(stopPendingDelete)

const fieldId = (field: string): string => `profile-${props.user.id}-${field}`
</script>

<template>
  <li class="space-y-3 px-3 py-3" data-testid="user-row">
    <form class="space-y-3" @submit.prevent="submit">
      <div>
        <label class="mb-1.5 block text-xs font-medium text-neutral-700" :for="fieldId('name')">
          {{ t('settings.profileNameLabel') }}
        </label>
        <input
          :id="fieldId('name')"
          v-model="name"
          type="text"
          maxlength="64"
          autocomplete="off"
          data-testid="user-name-input"
          class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
        />
      </div>

      <div>
        <label
          class="mb-1.5 block text-xs font-medium text-neutral-700"
          :for="fieldId('lb-username')"
        >
          {{ t('settings.profileListenBrainzUsernameLabel') }}
        </label>
        <input
          :id="fieldId('lb-username')"
          v-model="listenBrainzUsername"
          type="text"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          data-testid="user-lb-username-input"
          class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
        />
      </div>

      <div>
        <label class="mb-1.5 block text-xs font-medium text-neutral-700" :for="fieldId('lb-token')">
          {{ t('settings.profileListenBrainzTokenLabel') }}
          <span
            v-if="user.hasListenBrainzToken"
            data-testid="user-lb-token-set"
            class="ml-1 text-success"
            >✓ {{ t('settings.profileTokenSet') }}</span
          >
        </label>
        <input
          :id="fieldId('lb-token')"
          v-model="listenBrainzToken"
          type="password"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          data-testid="user-lb-token-input"
          :placeholder="
            user.hasListenBrainzToken
              ? t('settings.listenBrainzPlaceholderConfigured')
              : t('settings.listenBrainzPlaceholderEmpty')
          "
          class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
        />
      </div>

      <p
        v-if="hasOwnAccount && !user.hasListenBrainzToken"
        data-testid="user-no-listenbrainz-token"
        class="text-xs text-neutral-500"
      >
        {{ t('settings.profileNoListenBrainzToken') }}
      </p>
      <p
        v-else-if="!hasOwnAccount && hasMultipleProfiles"
        data-testid="user-no-listenbrainz"
        class="text-xs text-neutral-500"
      >
        {{ t('settings.profileNoListenBrainz') }}
      </p>
      <p
        v-else-if="!hasOwnAccount"
        data-testid="user-uses-global-listenbrainz"
        class="text-xs text-neutral-500"
      >
        {{ t('settings.profileUsesGlobalListenBrainz') }}
      </p>

      <p v-if="saved" data-testid="user-saved" class="text-xs font-medium text-success">
        {{ t('settings.profileSaved') }}
      </p>

      <div class="flex flex-wrap gap-2">
        <button
          type="submit"
          data-testid="user-save-button"
          class="min-h-11 shrink-0 rounded-lg bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-700"
        >
          {{ t('settings.profileSave') }}
        </button>
        <span
          v-if="isSelected"
          data-testid="this-is-me-marker"
          class="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-neutral-900 px-3 py-2 text-sm font-medium text-neutral-900"
        >
          ✓ {{ t('settings.profileThisIsMe') }}
        </span>
        <button
          v-else
          type="button"
          data-testid="this-is-me-button"
          class="min-h-11 shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          @click="emit('select')"
        >
          {{ t('settings.profileThisIsMe') }}
        </button>
        <button
          v-if="user.hasListenBrainzToken"
          type="button"
          data-testid="user-lb-token-clear"
          class="min-h-11 shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          @click="emit('clear-token')"
        >
          {{ t('settings.profileTokenClear') }}
        </button>
        <button
          type="button"
          data-testid="user-delete-button"
          class="min-h-11 shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-error hover:bg-error/10"
          @click="handleDelete"
        >
          {{ pendingDelete ? t('settings.profileDeleteConfirm') : t('settings.profileDelete') }}
        </button>
      </div>
    </form>
  </li>
</template>
