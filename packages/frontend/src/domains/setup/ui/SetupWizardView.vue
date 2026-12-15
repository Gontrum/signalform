<script setup lang="ts">
import { computed } from 'vue'
import LoadingSpinner from '@/ui/LoadingSpinner.vue'
import { setupSteps } from '../core/service'
import { useSetupWizard } from '../shell/useSetupWizard'

const {
  step,
  scanning,
  discoveredServers,
  scanError,
  manualHost,
  manualPort,
  selectedHost,
  players,
  playersError,
  loadingPlayers,
  selectedPlayerId,
  selectedPlayerName,
  fanartApiKey,
  discogsToken,
  saving,
  saveError,
  scan,
  selectServer,
  proceedToPlayer,
  selectPlayer,
  proceedToKeys,
  saveAndFinish,
  skipKeys,
  goBackToServer,
  finish,
  t,
} = useSetupWizard()

// One sentence around both values: German puts "verbunden" last, which no
// concatenation of host and player fragments could produce.
const connectedMessage = computed(() =>
  t('setup.doneConnected')
    .replace('{host}', selectedHost.value)
    .replace('{player}', selectedPlayerName.value),
)
</script>

<template>
  <main class="flex h-full overflow-y-auto bg-neutral-50 p-6" data-testid="setup-wizard">
    <!-- m-auto, not items-center: items-center clips an overflowing card's top edge. -->
    <div class="m-auto w-full max-w-lg rounded-2xl bg-white p-8 shadow-lg">
      <div class="mb-8 flex items-center gap-2" data-testid="step-indicator">
        <div
          v-for="(setupStepName, index) in setupSteps"
          :key="setupStepName"
          class="h-2 flex-1 rounded-full transition-colors"
          :class="setupSteps.indexOf(step) >= index ? 'bg-neutral-900' : 'bg-neutral-200'"
        />
      </div>

      <div v-if="step === 'server'" data-testid="step-server">
        <h1 class="mb-2 text-2xl font-bold text-neutral-900">{{ t('setup.title') }}</h1>
        <p class="mb-6 text-sm text-neutral-500">
          {{ t('setup.hint.connection') }}
        </p>

        <button
          type="button"
          data-testid="scan-button"
          class="mb-4 flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 px-4 py-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          :disabled="scanning"
          @click="scan"
        >
          <span v-if="scanning">{{ t('setup.scanning') }}</span>
          <span v-else>{{ t('setup.scan') }}</span>
        </button>

        <div
          v-if="discoveredServers.length > 0"
          class="mb-4 space-y-2"
          data-testid="discovered-servers"
        >
          <button
            v-for="server in discoveredServers"
            :key="`${server.host}:${server.port}`"
            type="button"
            data-testid="discovered-server-item"
            class="flex w-full items-start rounded-lg border p-3 text-left hover:bg-neutral-50"
            :class="selectedHost === server.host ? 'border-neutral-900' : 'border-neutral-200'"
            @click="selectServer(server.host, server.port)"
          >
            <div>
              <p class="text-sm font-medium text-neutral-900">{{ server.name }}</p>
              <p class="text-xs text-neutral-500">
                {{ server.host }}:{{ server.port }} · v{{ server.version }}
              </p>
            </div>
          </button>
        </div>

        <p v-if="scanError" data-testid="scan-error" class="mb-4 text-sm text-neutral-500">
          {{ scanError }}
        </p>

        <div class="mb-6 space-y-3" data-testid="manual-entry">
          <p class="text-xs font-medium uppercase tracking-wide text-neutral-600">
            {{ t('settings.section.advanced') }}
          </p>
          <div class="flex gap-2">
            <div class="min-w-0 flex-1">
              <label
                class="mb-1.5 block text-xs font-medium text-neutral-700"
                for="setup-manual-host"
                >{{ t('settings.hostLabel') }}</label
              >
              <input
                id="setup-manual-host"
                v-model="manualHost"
                type="text"
                placeholder="192.168.1.100"
                data-testid="manual-host-input"
                class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:border-neutral-900 focus:outline-none"
              />
            </div>
            <div class="w-24 shrink-0">
              <label
                class="mb-1.5 block text-xs font-medium text-neutral-700"
                for="setup-manual-port"
                >{{ t('settings.portLabel') }}</label
              >
              <input
                id="setup-manual-port"
                v-model="manualPort"
                type="number"
                placeholder="9000"
                data-testid="manual-port-input"
                class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:border-neutral-900 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          data-testid="proceed-to-player-button"
          class="w-full rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
          :disabled="!selectedHost && !manualHost.trim()"
          @click="proceedToPlayer"
        >
          {{ t('setup.next') }}
        </button>
      </div>

      <div v-else-if="step === 'player'" data-testid="step-player">
        <h1 class="mb-2 text-2xl font-bold text-neutral-900">{{ t('setup.playerTitle') }}</h1>
        <p class="mb-6 text-sm text-neutral-500">
          {{ t('setup.hint.player') }}
        </p>

        <div v-if="loadingPlayers" class="flex justify-center py-8" data-testid="players-loading">
          <LoadingSpinner size="md" color="neutral-900" />
        </div>

        <p v-else-if="playersError" data-testid="players-error" class="mb-4 text-sm text-error">
          {{ playersError }}
        </p>

        <div v-else class="mb-6 space-y-2" data-testid="player-list">
          <button
            v-for="player in players"
            :key="player.id"
            type="button"
            data-testid="player-item"
            class="flex w-full items-center justify-between rounded-lg border p-3 text-left hover:bg-neutral-50"
            :class="selectedPlayerId === player.id ? 'border-neutral-900' : 'border-neutral-200'"
            @click="selectPlayer(player)"
          >
            <div>
              <p class="text-sm font-medium text-neutral-900">{{ player.name }}</p>
              <p class="text-xs text-neutral-500">{{ player.model }}</p>
            </div>
            <span
              v-if="player.connected"
              data-testid="player-online-badge"
              class="rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success-content"
              >{{ t('setup.playerOnline') }}</span
            >
          </button>
        </div>

        <div class="flex gap-3">
          <button
            type="button"
            class="rounded-lg border border-neutral-200 px-4 py-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            @click="goBackToServer"
          >
            {{ t('setup.back') }}
          </button>
          <button
            type="button"
            data-testid="proceed-to-keys-button"
            class="flex-1 rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
            :disabled="!selectedPlayerId"
            @click="proceedToKeys"
          >
            {{ t('setup.next') }}
          </button>
        </div>
      </div>

      <div v-else-if="step === 'keys'" data-testid="step-keys">
        <h1 class="mb-2 text-2xl font-bold text-neutral-900">{{ t('setup.keysTitle') }}</h1>
        <p class="mb-6 text-sm text-neutral-500">
          {{ t('setup.hint.keys') }}
        </p>

        <div class="mb-6 space-y-6">
          <div>
            <label
              class="mb-1.5 block text-xs font-medium text-neutral-700"
              for="setup-fanart-key"
              >{{ t('setup.fanartKeyLabel') }}</label
            >
            <input
              id="setup-fanart-key"
              v-model="fanartApiKey"
              type="text"
              data-testid="fanart-key-input"
              :placeholder="t('setup.fanartKeyPlaceholder')"
              class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:border-neutral-900 focus:outline-none"
            />
            <p class="mt-1.5 text-xs text-neutral-500">
              {{ t('setup.hint.fanart') }}
              <a
                href="https://fanart.tv/profile/"
                target="_blank"
                rel="noopener noreferrer"
                class="underline hover:text-neutral-600"
                >fanart.tv/profile</a
              >.
            </p>
          </div>
          <div>
            <label
              class="mb-1.5 block text-xs font-medium text-neutral-700"
              for="setup-discogs-token"
              >{{ t('settings.discogsTokenLabel') }}</label
            >
            <input
              id="setup-discogs-token"
              v-model="discogsToken"
              type="text"
              data-testid="discogs-token-input"
              :placeholder="t('setup.discogsTokenPlaceholder')"
              class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:border-neutral-900 focus:outline-none"
            />
            <p class="mt-1.5 text-xs text-neutral-500">
              {{ t('setup.hint.discogs') }}
              <a
                href="https://www.discogs.com/settings/developers"
                target="_blank"
                rel="noopener noreferrer"
                class="underline hover:text-neutral-600"
                >discogs.com/settings/developers</a
              >.
            </p>
          </div>
        </div>

        <p v-if="saveError" data-testid="save-error" class="mb-4 text-sm text-error">
          {{ saveError }}
        </p>

        <div class="flex gap-3">
          <button
            type="button"
            data-testid="skip-keys-button"
            class="rounded-lg border border-neutral-200 px-4 py-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
            :disabled="saving"
            @click="skipKeys"
          >
            {{ t('setup.skip') }}
          </button>
          <button
            type="button"
            data-testid="save-button"
            class="flex-1 rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
            :disabled="saving"
            @click="saveAndFinish"
          >
            <span v-if="saving">{{ t('settings.saving') }}</span>
            <span v-else>{{ t('setup.save') }}</span>
          </button>
        </div>
      </div>

      <div v-else-if="step === 'done'" data-testid="step-done" class="text-center">
        <div class="mb-4 text-5xl">🎵</div>
        <h1 class="mb-2 text-2xl font-bold text-neutral-900">{{ t('setup.doneTitle') }}</h1>
        <p data-testid="setup-done-message" class="mb-8 text-sm text-neutral-500">
          {{ connectedMessage }}
        </p>
        <button
          type="button"
          data-testid="finish-button"
          class="w-full rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-700"
          @click="finish"
        >
          {{ t('setup.finish') }}
        </button>
      </div>
    </div>
  </main>
</template>
