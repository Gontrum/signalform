<script setup lang="ts">
import PageHeader from '@/ui/PageHeader.vue'
import LoadingSpinner from '@/ui/LoadingSpinner.vue'
import { useResponsiveLayout } from '@/app/useResponsiveLayout'
import UserProfilesSection from '@/domains/user/ui/UserProfilesSection.vue'
import { useSettingsView } from '../shell/useSettingsView'

const {
  lmsHost,
  lmsPort,
  lmsMacAddress,
  playerId,
  fanartApiKey,
  discogsToken,
  listenBrainzUsername,
  listenBrainzToken,
  language,
  hasFanartKey,
  hasDiscogsToken,
  hasListenBrainzToken,
  discovering,
  discoveredServers,
  discoverError,
  showServerDropdown,
  loadingPlayers,
  players,
  playersError,
  showPlayerDropdown,
  saving,
  saveSuccess,
  saveError,
  loading,
  loadError,
  personalRadioEnabled,
  scrobblingEnabled,
  scrobblingAvailable,
  personalRadioDiscovery,
  t,
  discover,
  selectServer,
  listPlayers,
  selectPlayer,
  save,
  runSetupWizard,
  handleDiscoveryChange,
  handlePersonalRadioToggle,
  handleScrobblingToggle,
} = useSettingsView()

const { isPhone } = useResponsiveLayout()

// Injected at build time via Vite `define` (see vite.config.ts).
const appVersion = __APP_VERSION__
</script>

<template>
  <div class="h-full overflow-y-auto" data-testid="settings-view">
    <PageHeader v-if="isPhone" :title="t('settings.title')" />
    <h1 v-else class="sr-only">{{ t('settings.title') }}</h1>

    <div class="mx-auto max-w-xl px-4 py-4 sm:px-6">
      <div v-if="loading" class="flex justify-center py-8" data-testid="settings-loading">
        <LoadingSpinner size="md" color="neutral-900" />
      </div>

      <p v-else-if="loadError" data-testid="settings-load-error" class="text-sm text-error">
        {{ t('settings.error.loadFailed') }}
      </p>

      <form v-else data-testid="settings-form" class="space-y-6" @submit.prevent="save">
        <section>
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-600">
            {{ t('settings.section.integration') }}
          </h2>

          <div class="space-y-3">
            <div class="flex flex-wrap items-end gap-2 sm:flex-nowrap">
              <div class="min-w-0 flex-1">
                <label class="mb-1.5 block text-xs font-medium text-neutral-700" for="lms-host">
                  {{ t('settings.hostLabel') }}
                </label>
                <input
                  id="lms-host"
                  v-model="lmsHost"
                  type="text"
                  data-testid="lms-host-input"
                  placeholder="192.168.1.100"
                  class="min-h-11 w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
                />
              </div>
              <div class="w-24">
                <label class="mb-1.5 block text-xs font-medium text-neutral-700" for="lms-port">
                  {{ t('settings.portLabel') }}
                </label>
                <input
                  id="lms-port"
                  v-model="lmsPort"
                  type="number"
                  data-testid="lms-port-input"
                  placeholder="9000"
                  class="min-h-11 w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
                />
              </div>
              <button
                type="button"
                data-testid="discover-button"
                class="min-h-11 w-full shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 sm:w-auto"
                :disabled="discovering"
                @click="discover"
              >
                <span v-if="discovering">{{ t('settings.discoverScanning') }}</span>
                <span v-else>{{ t('settings.discoverButton') }}</span>
              </button>
            </div>

            <p v-if="discoverError" data-testid="discover-error" class="text-xs text-error">
              {{
                discoverError === 'none'
                  ? t('settings.discoverNone')
                  : discoverError === 'failed'
                    ? t('settings.discoverFailed')
                    : discoverError
              }}
            </p>

            <div
              v-if="showServerDropdown && discoveredServers.length > 0"
              class="rounded-lg border border-neutral-200 bg-white shadow-sm"
              data-testid="server-dropdown"
            >
              <button
                v-for="server in discoveredServers"
                :key="`${server.host}:${server.port}`"
                type="button"
                data-testid="server-option"
                class="flex w-full flex-wrap items-start px-3 py-2 text-left text-sm hover:bg-neutral-50"
                @click="selectServer(server)"
              >
                <span class="font-medium text-neutral-900">{{ server.name }}</span>
                <span class="ml-2 text-neutral-500">{{ server.host }}:{{ server.port }}</span>
              </button>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-neutral-700" for="lms-mac">
                {{ t('settings.lmsMacAddress') }}
              </label>
              <input
                id="lms-mac"
                v-model="lmsMacAddress"
                type="text"
                data-testid="lms-mac-input"
                placeholder="aa:bb:cc:dd:ee:ff"
                class="min-h-11 w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
              />
              <p class="mt-1 text-xs text-neutral-500">{{ t('settings.lmsMacAddressHint') }}</p>
            </div>
          </div>
        </section>

        <section>
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-600">
            {{ t('settings.section.experience') }}
          </h2>

          <div class="space-y-3">
            <div class="flex items-end gap-2">
              <div class="min-w-0 flex-1">
                <label class="mb-1.5 block text-xs font-medium text-neutral-700" for="player-id">
                  {{ t('settings.playerIdLabel') }}
                </label>
                <input
                  id="player-id"
                  v-model="playerId"
                  type="text"
                  data-testid="player-id-input"
                  placeholder="aa:bb:cc:dd:ee:ff"
                  class="min-h-11 w-full rounded-lg border border-neutral-200 px-3 py-2 text-base font-mono focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
                />
              </div>
              <button
                type="button"
                data-testid="list-players-button"
                class="min-h-11 shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                :disabled="loadingPlayers || !lmsHost.trim()"
                @click="listPlayers"
              >
                <span v-if="loadingPlayers">{{ t('home.loading') }}</span>
                <span v-else>{{ t('settings.playersButton') }}</span>
              </button>
            </div>

            <p v-if="playersError" data-testid="players-error" class="text-xs text-error">
              {{
                playersError === 'none'
                  ? t('settings.playersNone')
                  : playersError.startsWith('failed:')
                    ? t('settings.playersFailed')
                        .replace('{host}', playersError.split(':')[1] ?? '')
                        .replace('{port}', playersError.split(':')[2] ?? '')
                    : playersError
              }}
            </p>

            <div
              v-if="showPlayerDropdown && players.length > 0"
              class="rounded-lg border border-neutral-200 bg-white shadow-sm"
              data-testid="player-dropdown"
            >
              <button
                v-for="player in players"
                :key="player.id"
                type="button"
                data-testid="player-option"
                class="flex w-full flex-wrap items-start px-3 py-2 text-left text-sm hover:bg-neutral-50"
                @click="selectPlayer(player)"
              >
                <span class="font-medium text-neutral-900">{{ player.name }}</span>
                <span class="ml-2 text-neutral-500">{{ player.model }}</span>
              </button>
            </div>
          </div>
        </section>

        <section>
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-600">
            {{ t('settings.languageSection') }}
          </h2>

          <div class="space-y-3">
            <div class="flex flex-col gap-2">
              <label class="text-xs font-medium text-neutral-700" for="language-select">
                {{ t('settings.languageLabel') }}
              </label>
              <select
                id="language-select"
                v-model="language"
                data-testid="language-select"
                class="min-h-11 w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
              >
                <option value="en">{{ t('settings.languageEnglish') }}</option>
                <option value="de">{{ t('settings.languageGerman') }}</option>
              </select>
            </div>
          </div>
        </section>

        <section>
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-600">
            {{ t('settings.apiKeysSection') }}
          </h2>

          <div class="space-y-4">
            <div>
              <label class="mb-1.5 block text-xs font-medium text-neutral-700" for="fanart-key">
                {{ t('settings.fanartKeyLabel') }}
                <span
                  v-if="hasFanartKey"
                  data-testid="fanart-key-configured"
                  class="ml-1 text-success"
                  >✓ {{ t('settings.apiKeyConfigured') }}</span
                >
              </label>
              <input
                id="fanart-key"
                v-model="fanartApiKey"
                type="text"
                data-testid="fanart-key-input"
                :placeholder="
                  hasFanartKey
                    ? t('settings.fanartPlaceholderConfigured')
                    : t('settings.fanartPlaceholderEmpty')
                "
                class="min-h-11 w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
              />
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-neutral-700" for="discogs-token">
                {{ t('settings.discogsTokenLabel') }}
                <span
                  v-if="hasDiscogsToken"
                  data-testid="discogs-token-configured"
                  class="ml-1 text-success"
                  >✓ {{ t('settings.apiKeyConfigured') }}</span
                >
              </label>
              <input
                id="discogs-token"
                v-model="discogsToken"
                type="password"
                data-testid="discogs-token-input"
                :placeholder="
                  hasDiscogsToken
                    ? t('settings.discogsPlaceholderConfigured')
                    : t('settings.discogsPlaceholderEmpty')
                "
                class="min-h-11 w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
              />
              <p class="mt-1 text-xs text-neutral-500">{{ t('settings.discogsTokenHint') }}</p>
            </div>

            <div>
              <label
                class="mb-1.5 block text-xs font-medium text-neutral-700"
                for="listenbrainz-username"
              >
                {{ t('settings.listenBrainzUsernameLabel') }}
              </label>
              <input
                id="listenbrainz-username"
                v-model="listenBrainzUsername"
                type="text"
                autocomplete="username"
                autocapitalize="off"
                spellcheck="false"
                data-testid="listenbrainz-username-input"
                class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
              />
              <p data-testid="listenbrainz-global-hint" class="mt-1 text-xs text-neutral-500">
                {{ t('settings.listenBrainzGlobalHint') }}
              </p>
            </div>

            <div>
              <label
                class="mb-1.5 block text-xs font-medium text-neutral-700"
                for="listenbrainz-token"
              >
                {{ t('settings.listenBrainzTokenLabel') }}
                <span
                  v-if="hasListenBrainzToken"
                  data-testid="listenbrainz-token-configured"
                  class="ml-1 text-success"
                  >✓ {{ t('settings.apiKeyConfigured') }}</span
                >
              </label>
              <input
                id="listenbrainz-token"
                v-model="listenBrainzToken"
                type="password"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                data-testid="listenbrainz-token-input"
                :placeholder="
                  hasListenBrainzToken
                    ? t('settings.listenBrainzPlaceholderConfigured')
                    : t('settings.listenBrainzPlaceholderEmpty')
                "
                class="w-full rounded-lg border border-neutral-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2"
              />
              <p class="mt-1 text-xs text-neutral-500">{{ t('settings.listenBrainzTokenHint') }}</p>
            </div>
          </div>
        </section>

        <section data-testid="listening-section">
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-600">
            {{ t('settings.listeningSection') }}
          </h2>

          <div class="space-y-4">
            <!-- Personal Radio toggle -->
            <div class="flex items-start justify-between gap-4" data-testid="personal-radio-row">
              <div>
                <p class="text-sm font-medium text-neutral-900">
                  {{ t('settings.personalRadio') }}
                </p>
                <p class="text-xs text-neutral-500">{{ t('settings.personalRadioHint') }}</p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="personalRadioEnabled"
                :aria-label="t('settings.personalRadio')"
                data-testid="personal-radio-toggle"
                class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors hover:opacity-90 focus:outline-none"
                :class="personalRadioEnabled ? 'bg-neutral-900' : 'bg-neutral-200'"
                @click="handlePersonalRadioToggle(!personalRadioEnabled)"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform"
                  :class="personalRadioEnabled ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

            <!-- Discovery slider (only when personal radio enabled) -->
            <div
              v-if="personalRadioEnabled"
              class="space-y-2"
              data-testid="discovery-slider-section"
            >
              <label class="text-xs font-medium text-neutral-700" for="discovery-slider">
                {{ t('settings.discoverySlider') }}
              </label>
              <div class="flex items-center gap-2">
                <span class="text-xs text-neutral-500">{{ t('settings.discoveryComfort') }}</span>
                <input
                  id="discovery-slider"
                  type="range"
                  min="0"
                  max="100"
                  :value="personalRadioDiscovery"
                  data-testid="discovery-slider"
                  class="flex-1"
                  @change="handleDiscoveryChange(Number(($event.target as HTMLInputElement).value))"
                />
                <span class="text-xs text-neutral-500">{{ t('settings.discoveryNew') }}</span>
              </div>
            </div>

            <!-- Scrobbling toggle -->
            <div
              class="flex items-start justify-between gap-4"
              :class="!scrobblingAvailable ? 'opacity-50' : ''"
              data-testid="scrobbling-row"
            >
              <div>
                <p class="text-sm font-medium text-neutral-900">
                  {{ t('settings.scrobbling') }}
                </p>
                <p class="text-xs text-neutral-500">{{ t('settings.scrobblingHint') }}</p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="scrobblingEnabled"
                :aria-label="t('settings.scrobbling')"
                :disabled="!scrobblingAvailable"
                data-testid="scrobbling-toggle"
                class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors hover:opacity-90 focus:outline-none disabled:cursor-not-allowed"
                :class="scrobblingEnabled ? 'bg-neutral-900' : 'bg-neutral-200'"
                @click="handleScrobblingToggle(!scrobblingEnabled)"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform"
                  :class="scrobblingEnabled ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>
          </div>
        </section>

        <p
          v-if="saveSuccess"
          data-testid="save-success"
          class="rounded-lg bg-success/10 px-4 py-3 text-sm font-medium text-success-content"
        >
          {{ t('settings.saveSuccess') }}
        </p>
        <p
          v-if="saveError"
          data-testid="save-error"
          class="rounded-lg bg-error/10 px-4 py-3 text-sm font-medium text-error-content"
        >
          {{ t('settings.error.saveFailed') }}
        </p>

        <div class="flex items-center justify-between">
          <button
            type="submit"
            data-testid="save-button"
            class="rounded-lg bg-neutral-900 px-6 py-2.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
            :disabled="saving"
          >
            <span v-if="saving">{{ t('settings.saving') }}</span>
            <span v-else>{{ t('settings.saveButton') }}</span>
          </button>

          <button
            type="button"
            data-testid="run-setup-button"
            class="min-h-11 text-sm text-neutral-500 underline hover:text-neutral-900"
            @click="runSetupWizard"
          >
            {{ t('settings.runSetupAgain') }}
          </button>
        </div>
      </form>

      <UserProfilesSection v-if="!loading && !loadError" class="mt-6" />

      <p data-testid="app-version" class="mt-8 text-center text-xs text-neutral-500">
        Signalform v{{ appVersion }}
      </p>
    </div>
  </div>
</template>
