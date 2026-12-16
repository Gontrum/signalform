<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import { BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import { useUserProfiles } from '../shell/useUserProfiles'
import UserProfileCard from './UserProfileCard.vue'

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const {
  users,
  selectedUserId,
  scrobbleTargetName,
  scrobblesNobody,
  newProfileName,
  actionError,
  savedUserId,
  addProfile,
  saveProfile,
  clearToken,
  removeProfile,
  selectProfile,
} = useUserProfiles()
</script>

<template>
  <section data-testid="users-section">
    <h2 class="mb-1 text-sm font-semibold uppercase tracking-wide text-text-muted">
      {{ t('settings.profilesSection') }}
    </h2>
    <p class="mb-3 text-xs text-text-faint">{{ t('settings.profilesHint') }}</p>

    <div class="space-y-4">
      <ul
        v-if="users.length > 0"
        class="divide-y divide-border-subtle rounded-lg border border-border bg-surface"
      >
        <UserProfileCard
          v-for="user in users"
          :key="user.id"
          :user="user"
          :is-selected="selectedUserId === user.id"
          :has-multiple-profiles="users.length > 1"
          :saved="savedUserId === user.id"
          @save="(draft) => saveProfile(user, draft)"
          @clear-token="clearToken(user.id)"
          @delete="removeProfile(user.id)"
          @select="selectProfile(user.id)"
        />
      </ul>

      <p v-if="actionError" data-testid="user-action-error" class="text-sm text-error-content">
        {{ t('settings.profileActionError') }}
      </p>

      <form class="flex items-end gap-2" @submit.prevent="addProfile">
        <div class="min-w-0 flex-1">
          <label class="mb-1.5 block text-xs font-medium text-text-secondary" for="new-user-name">
            {{ t('settings.profileAddLabel') }}
          </label>
          <input
            id="new-user-name"
            v-model="newProfileName"
            type="text"
            maxlength="64"
            autocomplete="off"
            data-testid="new-user-input"
            class="min-h-11 w-full rounded-lg border border-border px-3 py-2 text-base"
          />
        </div>
        <button
          type="submit"
          data-testid="add-user-button"
          class="shrink-0"
          :class="BUTTON_SECONDARY_CLASS"
        >
          {{ t('settings.profileAddButton') }}
        </button>
      </form>

      <p
        v-if="scrobbleTargetName !== undefined"
        data-testid="scrobble-target"
        class="text-xs text-text-faint"
      >
        {{ t('settings.scrobbleTarget') }}:
        <span class="font-medium text-text-secondary">{{ scrobbleTargetName }}</span>
      </p>
      <p
        v-else-if="scrobblesNobody"
        data-testid="scrobble-target-none"
        class="text-xs text-text-faint"
      >
        {{ t('settings.scrobbleTargetNone') }}
      </p>
    </div>
  </section>
</template>
