<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue'
import Banner from '@/ui/Banner.vue'
import PageHeader from '@/ui/PageHeader.vue'
import LoadingSpinner from '@/ui/LoadingSpinner.vue'
import EmptyState from '@/ui/EmptyState.vue'
import AutocompleteDropdown from './AutocompleteDropdown.vue'
import { useI18nStore } from '@/app/i18nStore'
import { useResponsiveLayout } from '@/app/useResponsiveLayout'
import SearchResultsList from './SearchResultsList.vue'
import TagChipRow from './TagChipRow.vue'
import TagAlbumGrid from '@/domains/tags/ui/TagAlbumGrid.vue'
import { buildCountLabel } from '@/domains/enrichment/core/service'
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from '@/platform/ui/buttons'
import { useSearchPanel } from '../shell/useSearchPanel'
import { useSearchGenreMatch } from '../shell/useSearchGenreMatch'
import { useTagAlbums } from '@/domains/tags/shell/useTagAlbums'

const { isPhone } = useResponsiveLayout()

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)

const {
  searchStore,
  searchQuery,
  searchInputEl,
  focusSearchInputUnlessTouch,
  showMinLengthHint,
  showLoadingIndicator,
  showAutocomplete,
  activeIndex,
  showFullResults,
  activeTagId,
  submittedText,
  selectTag,
  displayedTracks,
  displayedAlbums,
  displayedArtists,
  displayedTags,
  handleQueryChange,
  handleArrowDown,
  handleArrowUp,
  handleEscapeKey,
  handleSelect,
  handleEnterKey,
  handlePlayTrack,
  handleNavigateArtist,
  handleNavigateAlbum,
  handleNavigateTidalAlbum,
  handlePlayAlbum,
  backToSearch,
  personalRadioEnabled,
  personalRadioAvailable,
  showProfileListenBrainzHint,
  listenBrainzHintKey,
  personalRadioLoading,
  personalRadioError,
  handlePersonalRadioStart,
  lovedRadioLoading,
  lovedRadioError,
  startLovedRadioMode,
} = useSearchPanel()

const { matchedGenre, genreRadioLoading, genreRadioError, handleGenreRadioStart } =
  useSearchGenreMatch(submittedText)

const genreRadioLabel = computed(() => {
  const name = matchedGenre.value
  return name === undefined ? undefined : t('search.genreRadioFor').replace('{name}', () => name)
})

const {
  status: tagStatus,
  errorKind: tagErrorKind,
  albums: tagAlbums,
  hasMore: tagHasMore,
  isLoadingMore: tagIsLoadingMore,
  resolvingKey: tagResolvingKey,
  loadMore: loadMoreTagAlbums,
  retry: retryTagAlbums,
  handleAlbumClick: handleTagAlbumClick,
} = useTagAlbums()

// Read per call like `t`: the language lands after setup, and the host default
// would otherwise group 1,234 into an otherwise German page.
const locale = (): string => i18nStore.currentLanguage

// The bare number is read out as "7" by a screen reader, which names nothing.
const suggestionCountLabel = computed(() => {
  const count = searchStore.suggestionCount

  return buildCountLabel(count, t('home.suggestionsOne'), t('home.suggestionsOther'), locale())
})

const paneClass = computed(() =>
  showFullResults.value
    ? 'flex-1 min-h-0 overflow-y-auto px-4 sm:px-6'
    : 'flex min-h-0 flex-1 flex-col overflow-y-auto px-4 sm:px-6',
)

const paneEl = useTemplateRef<HTMLDivElement>('paneEl')

watch(
  showFullResults,
  () => {
    if (paneEl.value !== null) {
      paneEl.value.scrollTop = 0
    }
  },
  { flush: 'post' },
)

const showTagChips = computed(() => !showFullResults.value || activeTagId.value !== undefined)

const tagChipRow = useTemplateRef<InstanceType<typeof TagChipRow>>('tagChipRow')

watch(showTagChips, async (shown): Promise<void> => {
  const row: unknown = tagChipRow.value?.$el
  if (shown || !(row instanceof HTMLElement) || !row.contains(document.activeElement)) {
    return
  }
  await nextTick()
  focusSearchInputUnlessTouch()
})

const columnClass = computed(() =>
  showFullResults.value ? 'w-full py-4' : 'm-auto w-full max-w-2xl py-4',
)

const searchFieldClass = computed(() =>
  showFullResults.value ? 'sticky top-0 z-raised mb-2 bg-white py-2' : 'mb-4',
)
</script>

<template>
  <div data-testid="search-container" class="flex h-full flex-col bg-white">
    <PageHeader v-if="isPhone" :title="t('nav.search')" />
    <h1 v-else class="sr-only">{{ t('nav.search') }}</h1>
    <div
      ref="paneEl"
      :class="paneClass"
      :data-testid="showFullResults ? 'full-results-list' : 'search-home'"
    >
      <div :class="columnClass">
        <TagChipRow
          v-if="showTagChips"
          ref="tagChipRow"
          class="mb-4"
          :active-tag-id="activeTagId"
          @select="selectTag"
        />

        <div data-testid="search-field" :class="searchFieldClass">
          <div class="relative">
            <input
              ref="searchInputEl"
              v-model="searchQuery"
              type="text"
              :class="showFullResults ? 'pl-4 pr-12' : 'px-4'"
              class="w-full rounded-lg border border-neutral-300 bg-white py-3 text-base text-neutral-900 placeholder:text-neutral-500 transition-all duration-200 ease-out focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent-500"
              :placeholder="t('home.searchPlaceholder')"
              :aria-label="t('home.searchPlaceholder')"
              role="combobox"
              :aria-expanded="searchStore.hasSuggestions"
              :aria-activedescendant="
                activeIndex >= 0 ? `suggestion-item-${activeIndex}` : undefined
              "
              aria-controls="autocomplete-dropdown"
              data-testid="search-input"
              autocomplete="off"
              @input="handleQueryChange"
              @keydown.enter.prevent="handleEnterKey"
              @keydown.down.prevent="handleArrowDown"
              @keydown.up.prevent="handleArrowUp"
              @keydown.esc="handleEscapeKey"
            />

            <button
              v-if="showFullResults"
              type="button"
              data-testid="back-button"
              :aria-label="t('search.clear')"
              :class="[ICON_BUTTON_CLASS, 'absolute right-1 top-1/2 -translate-y-1/2']"
              @click="backToSearch"
            >
              <svg
                class="h-5 w-5"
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
            </button>

            <AutocompleteDropdown
              v-if="showAutocomplete"
              :suggestions="searchStore.autocompleteSuggestions"
              :is-loading="showLoadingIndicator"
              :is-empty="
                !searchStore.hasSuggestions &&
                searchQuery.trim().length >= 2 &&
                !searchStore.isAutocompleteLoading
              "
              :error="searchStore.autocompleteError"
              :query="searchQuery"
              :active-index="activeIndex"
              @select="handleSelect"
              @search="handleEnterKey"
            />

            <!-- Minimum length hint -->
            <div
              v-if="showMinLengthHint"
              class="absolute top-full z-raised mt-1 w-full rounded-lg bg-neutral-100 p-3 text-center text-xs text-neutral-600 shadow-sm"
              role="status"
              aria-live="polite"
              data-testid="min-length-hint"
            >
              {{ t('home.minLengthHint') }}
            </div>
          </div>
        </div>

        <div
          v-if="showFullResults && genreRadioLabel !== undefined"
          class="mb-4 flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            data-testid="genre-radio-from-search-button"
            :disabled="genreRadioLoading"
            :class="BUTTON_SECONDARY_CLASS"
            @click="handleGenreRadioStart"
          >
            {{ genreRadioLoading ? t('search.genreRadioSearching') : genreRadioLabel }}
          </button>
          <span
            v-if="genreRadioError"
            class="text-xs text-error-content"
            data-testid="genre-radio-search-error"
          >
            {{ t('artist.genreRadioError') }}
          </span>
        </div>

        <!-- Results Count (for autocomplete) -->
        <div
          v-if="!showFullResults && searchStore.hasSuggestions"
          class="mt-4 text-center text-sm text-neutral-500"
          aria-live="polite"
          aria-atomic="true"
          data-testid="results-count"
        >
          {{ suggestionCountLabel }}
        </div>

        <!-- Personal Radio — only shown when feature is enabled in settings -->
        <div
          v-if="!showFullResults && personalRadioEnabled"
          class="mt-6 flex flex-col items-center gap-2"
        >
          <p
            v-if="showProfileListenBrainzHint"
            class="max-w-sm text-center text-xs text-neutral-500"
            data-testid="radio-profile-listenbrainz-hint"
          >
            {{ t(listenBrainzHintKey) }}
          </p>
          <template v-if="personalRadioAvailable">
            <button
              type="button"
              data-testid="personal-radio-button"
              :disabled="personalRadioLoading"
              :class="BUTTON_SECONDARY_CLASS"
              @click="handlePersonalRadioStart"
            >
              {{ personalRadioLoading ? t('home.personalRadioStarting') : t('home.personalRadio') }}
            </button>
            <span
              v-if="personalRadioError"
              class="text-xs text-error-content"
              data-testid="personal-radio-error"
            >
              {{ t('home.personalRadioError') }}
            </span>
            <button
              type="button"
              data-testid="loved-radio-button"
              :disabled="lovedRadioLoading"
              :class="BUTTON_SECONDARY_CLASS"
              @click="startLovedRadioMode"
            >
              {{ lovedRadioLoading ? t('home.lovedRadioStarting') : t('home.lovedRadio') }}
            </button>
            <span
              v-if="lovedRadioError"
              class="text-xs text-error-content"
              data-testid="loved-radio-error"
            >
              {{ t('home.lovedRadioError') }}
            </span>
          </template>
        </div>

        <template v-if="showFullResults">
          <TagAlbumGrid
            v-if="activeTagId !== undefined"
            :status="tagStatus"
            :error-kind="tagErrorKind"
            :albums="tagAlbums"
            :has-more="tagHasMore"
            :is-loading-more="tagIsLoadingMore"
            :resolving-key="tagResolvingKey"
            @load-more="loadMoreTagAlbums"
            @retry="retryTagAlbums"
            @album-click="handleTagAlbumClick"
          />

          <template v-else>
            <!-- Tidal Unavailable Warning -->
            <Banner
              v-if="searchStore.showTidalWarning"
              variant="warning"
              politeness="polite"
              class="mb-4"
              data-testid="tidal-unavailable-warning"
            >
              {{ t('home.tidalUnavailable') }}
            </Banner>

            <!-- Loading State -->
            <div
              v-if="searchStore.isFullResultsLoading"
              class="flex min-h-64 items-center justify-center"
              data-testid="full-results-loading"
            >
              <div class="text-center">
                <LoadingSpinner size="md" color="current" />
                <p class="mt-4 text-sm text-neutral-500">{{ t('home.searching') }}</p>
              </div>
            </div>

            <!-- Error State -->
            <div
              v-else-if="searchStore.fullResultsError"
              class="flex min-h-64 items-center justify-center"
              data-testid="full-results-error"
            >
              <div class="text-center">
                <p class="text-lg font-medium text-error-content">
                  {{ searchStore.fullResultsError }}
                </p>
                <button
                  type="button"
                  data-testid="full-results-retry"
                  :class="[BUTTON_PRIMARY_CLASS, 'mt-4']"
                  @click="handleEnterKey"
                >
                  {{ t('common.tryAgain') }}
                </button>
              </div>
            </div>

            <!-- Empty State -->
            <div
              v-else-if="
                searchStore.fullResults &&
                searchStore.fullResults.tracks.length === 0 &&
                searchStore.fullResults.albums.length === 0 &&
                searchStore.fullResults.artists.length === 0 &&
                searchStore.fullResults.tags.length === 0
              "
              class="flex min-h-64 items-center justify-center"
              data-testid="empty-state"
            >
              <EmptyState
                :title="t('home.emptyState.title')"
                :subtitle="t('home.emptyState.description')"
              >
                <template #icon>
                  <svg
                    class="h-12 w-12 text-neutral-500"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
                    />
                  </svg>
                </template>
              </EmptyState>
            </div>

            <!-- Results List -->
            <SearchResultsList
              v-else-if="searchStore.fullResults"
              :results="displayedTracks"
              :albums="displayedAlbums"
              :artists="displayedArtists"
              :tags="displayedTags"
              @play="handlePlayTrack"
              @play-album="handlePlayAlbum"
              @navigate-artist="handleNavigateArtist"
              @navigate-album="handleNavigateAlbum"
              @navigate-tidal-album="handleNavigateTidalAlbum"
            />
          </template>
        </template>
      </div>
    </div>
  </div>
</template>
