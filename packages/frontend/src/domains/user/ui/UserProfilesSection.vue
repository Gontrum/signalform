<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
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
    <h2 class="mb-1 text-sm font-semibold uppercase tracking-wide text-neutral-600">
      {{ t('settings.profilesSection') }}
    </h2>
    <p class="mb-3 text-xs text-neutral-500">{{ t('settings.profilesHint') }}</p>

    <div class="space-y-4">
      <ul
        v-if="users.length > 0"
        class="divide-y divide-neutral-100 rounded-lg border border-neutral-200 bg-white"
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

      <p v-if="actionError" data-testid="user-action-error" class="text-sm text-error">
        {{ t('settings.profileActionError') }}
      </p>

      <form class="flex items-end gap-2" @submit.prevent="addProfile">
        <div class="min-w-0 flex-1">
          <label class="mb-1.5 block text-xs font-medium text-neutral-700" for="new-user-name">
            {{ t('settings.profileAddLabel') }}
          </label>
          <input
            id="new-user-name"
            v-model="newProfileName"
            type="text"
            maxlength="64"
            autocomplete="off"
            data-testid="new-user-input"
            class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
          />
        </div>
        <button
          type="submit"
          data-testid="add-user-button"
          class="min-h-11 shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
        >
          {{ t('settings.profileAddButton') }}
        </button>
      </form>

      <p
        v-if="scrobbleTargetName !== undefined"
        data-testid="scrobble-target"
        class="text-xs text-neutral-500"
      >
        {{ t('settings.scrobbleTarget') }}:
        <span class="font-medium text-neutral-700">{{ scrobbleTargetName }}</span>
      </p>
      <p
        v-else-if="scrobblesNobody"
        data-testid="scrobble-target-none"
        class="text-xs text-neutral-500"
      >
        {{ t('settings.scrobbleTargetNone') }}
      </p>
    </div>
  </section>
</template>
