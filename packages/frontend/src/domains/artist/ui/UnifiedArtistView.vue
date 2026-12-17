<script setup lang="ts">
import { onMounted, useTemplateRef, watch } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import PageHeader from '@/ui/PageHeader.vue'
import LoadingArea from '@/ui/LoadingArea.vue'
import TrackRow from '@/ui/TrackRow.vue'
import ArtistHero from './ArtistHero.vue'
import EnrichmentSkeleton from './EnrichmentSkeleton.vue'
import SimilarArtistGrid from './SimilarArtistGrid.vue'
import TopTracksSkeleton from './TopTracksSkeleton.vue'
import UnifiedArtistSkeleton from './UnifiedArtistSkeleton.vue'
import { buildCountLabel } from '@/domains/enrichment/core/service'
import { useTrackRowPlayback } from '@/domains/playback/shell/useTrackRowPlayback'
import { BUTTON_PRIMARY_CLASS, BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import { chipClass } from '@/platform/ui/chips'
import { useUnifiedArtistView } from '../shell/useUnifiedArtistView'
import type { ArtistTopTrack } from '../core/types'

const i18n = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18n.t(key)

// Read per call like `t`: the language lands after setup, and the host default
// would otherwise group 1,234,567 into an otherwise German page.
const locale = (): string => i18n.currentLanguage
const {
  status,
  data,
  errorMessage,
  enrichment,
  enrichmentLoading,
  enrichmentError,
  heroImageUrl,
  similarArtists,
  artistName,
  coverErrors,
  topTracks,
  topTracksLoading,
  topTrackQueueState,
  albumSort,
  sortedLocalAlbums,
  sortedTidalAlbums,
  handleLocalAlbumClick,
  handleTidalAlbumClick,
  handleSimilarArtistClick,
  handleTopTrackPlay,
  handleTopTrackAddToQueue,
  handleAllTopTracksAddToQueue,
  onCoverError,
  setAlbumSort,
  radioLoading,
  radioError,
  handleStartArtistRadio,
  genreRadioLoading,
  genreRadioError,
  genreRadioActiveTag,
  handleGenreRadioStart,
} = useUnifiedArtistView(t('artist.errorNotFoundMessage'))

const scroller = useTemplateRef<HTMLElement>('scroller')
const header = useTemplateRef<InstanceType<typeof PageHeader>>('header')

const focusTitle = (): void => {
  header.value?.focusTitle()
}

onMounted(focusTitle)
// Another artist only changes the query, so this view is not mounted again.
watch(
  artistName,
  () => {
    scroller.value?.scrollTo({ top: 0 })
    focusTitle()
  },
  { flush: 'post' },
)

const { rowState, isRowPending, tapRow } = useTrackRowPlayback()

// Two ranks can resolve to the same library track, so neither id nor url is unique.
const topTrackRowKey = (track: ArtistTopTrack): string => `${String(track.rank)}-${track.url}`

const handleTopTrackTap = (track: ArtistTopTrack): void => {
  tapRow({
    key: topTrackRowKey(track),
    url: track.url,
    play: () => void handleTopTrackPlay(track),
  })
}

const listenersLabel = (count: number): string =>
  buildCountLabel(count, t('enrichment.listenersOne'), t('enrichment.listenersOther'), locale())

const playsLabel = (count: number): string =>
  buildCountLabel(count, t('enrichment.playsOne'), t('enrichment.playsOther'), locale())
</script>

<template>
  <div
    ref="scroller"
    class="h-full min-h-0 overflow-y-auto bg-surface"
    data-testid="unified-artist-view"
  >
    <PageHeader ref="header" :title="artistName" :show-back="true" />

    <!-- Loading -->
    <LoadingArea v-if="status === 'loading'" class="px-4 py-4 sm:px-6" data-testid="loading-state">
      <UnifiedArtistSkeleton :artist-name="artistName" :hero-image-url="heroImageUrl" />
    </LoadingArea>

    <!-- Error -->
    <div
      v-else-if="status === 'error'"
      class="flex h-64 items-center justify-center px-4 py-4 sm:px-6"
      data-testid="error-state"
    >
      <p class="text-lg font-medium wrap-anywhere text-error-content">
        {{ errorMessage || t('artist.errorServerMessage') }}
      </p>
    </div>

    <!-- Success -->
    <div v-else-if="status === 'success' && data" class="px-4 py-4 sm:px-6">
      <!-- Artist header (with optional hero background) -->
      <ArtistHero :hero-image-url="heroImageUrl">
        <template #default="{ hasImage }">
          <h1
            data-testid="artist-name"
            :class="
              hasImage
                ? 'text-3xl font-bold wrap-anywhere text-white'
                : 'text-3xl font-bold wrap-anywhere text-text'
            "
          >
            {{ artistName }}
          </h1>

          <div class="mt-4 flex items-center gap-3">
            <button
              type="button"
              data-testid="artist-radio-button"
              :disabled="radioLoading"
              :class="
                hasImage
                  ? 'min-h-11 rounded-full bg-white/20 outline-white border border-white/40 px-4 py-2 text-sm font-medium text-white hover:bg-white/30 disabled:cursor-not-allowed disabled:opacity-50'
                  : [BUTTON_PRIMARY_CLASS, 'outline-white -outline-offset-4']
              "
              @click="handleStartArtistRadio"
            >
              {{ radioLoading ? t('artist.radioStarting') : t('artist.startRadio') }}
            </button>
            <span
              v-if="radioError"
              data-testid="artist-radio-error"
              :class="hasImage ? 'text-sm text-error/70' : 'text-sm text-error-content'"
            >
              {{ t('artist.radioError') }}
            </span>
          </div>

          <!-- Enrichment heading -->
          <h2
            v-if="enrichment || enrichmentError.kind !== 'none'"
            data-testid="artist-enrichment-heading"
            :class="
              hasImage
                ? 'mt-3 text-sm font-semibold uppercase tracking-wide text-white/80'
                : 'mt-3 text-sm font-semibold uppercase tracking-wide text-text-muted'
            "
          >
            {{ t('artist.enrichment.heading') }}
          </h2>

          <!-- Enrichment skeleton -->
          <EnrichmentSkeleton
            v-if="enrichmentLoading"
            data-testid="enrichment-skeleton"
            :on-image="hasImage"
          />

          <!-- Enrichment error message -->
          <p
            v-else-if="enrichmentError.kind === 'not-found'"
            data-testid="enrichment-error-not-found"
            :class="hasImage ? 'mt-2 text-sm text-white/70' : 'mt-2 text-sm text-text-faint'"
          >
            {{ t('artist.enrichment.error.notFound') }}
          </p>
          <p
            v-else-if="enrichmentError.kind === 'unavailable'"
            data-testid="enrichment-error-unavailable"
            :class="hasImage ? 'mt-2 text-sm text-white/70' : 'mt-2 text-sm text-text-faint'"
          >
            {{ t('artist.enrichment.error.unavailable') }}
          </p>

          <!-- Enrichment data -->
          <template v-else-if="enrichment">
            <div
              v-if="enrichment.listeners > 0 || enrichment.playcount > 0"
              data-testid="enrichment-stats"
              :class="hasImage ? 'mt-1 text-sm text-white/80' : 'mt-1 text-sm text-text-faint'"
            >
              {{ listenersLabel(enrichment.listeners) }} ·
              {{ playsLabel(enrichment.playcount) }}
            </div>
            <p
              v-if="enrichment.bio"
              data-testid="enrichment-bio"
              :class="
                hasImage
                  ? 'mt-3 text-sm text-white/80 leading-relaxed wrap-anywhere line-clamp-4'
                  : 'mt-3 text-sm text-text-muted leading-relaxed wrap-anywhere line-clamp-4'
              "
            >
              {{ enrichment.bio }}
            </p>
            <div
              v-if="enrichment.tags.length > 0"
              data-testid="enrichment-tags"
              class="mt-3 flex flex-wrap gap-2"
            >
              <button
                v-for="tag in enrichment.tags"
                :key="tag"
                type="button"
                data-testid="genre-tag-radio-button"
                :disabled="genreRadioLoading"
                :class="[
                  'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border px-4 py-1 text-sm wrap-anywhere transition disabled:opacity-50',
                  hasImage ? 'outline-white' : '-outline-offset-2',
                  genreRadioError && genreRadioActiveTag === tag
                    ? hasImage
                      ? 'border-error text-error'
                      : 'border-error text-error-content'
                    : hasImage
                      ? 'border-white/40 text-white/80 hover:bg-white/10'
                      : 'border-border text-text-muted hover:bg-surface-sunken',
                ]"
                @click="handleGenreRadioStart(tag)"
              >
                {{ genreRadioLoading && genreRadioActiveTag === tag ? '…' : tag }}
              </button>
            </div>
            <p
              v-if="genreRadioError"
              data-testid="genre-radio-error"
              :class="hasImage ? 'mt-1 text-xs text-error/70' : 'mt-1 text-xs text-error-content'"
            >
              {{ t('artist.genreRadioError') }}
            </p>
          </template>
        </template>
      </ArtistHero>

      <!-- Top tracks section -->
      <section
        v-if="topTracksLoading || topTracks.length > 0"
        data-testid="top-tracks-section"
        class="mb-8"
      >
        <div class="mb-3 flex min-h-11 items-center justify-between gap-3">
          <h2 class="text-lg font-semibold text-text">
            {{ t('artist.topTracksHeading') }}
          </h2>
          <button
            v-if="topTracks.length > 0 && !topTracksLoading"
            type="button"
            data-testid="top-tracks-add-all-button"
            :class="[BUTTON_SECONDARY_CLASS, 'shrink-0']"
            @click="handleAllTopTracksAddToQueue()"
          >
            {{ t('artist.addAllTopTracksToQueue') }}
          </button>
        </div>
        <TopTracksSkeleton v-if="topTracksLoading" data-testid="top-tracks-loading" />
        <ol v-else data-testid="top-tracks-list" class="space-y-1">
          <li v-for="track in topTracks" :key="track.rank">
            <TrackRow
              :title="track.title"
              :album="track.album"
              :track-number="track.rank"
              :current-state="rowState(track.url)"
              :queue-state="topTrackQueueState(track.url)"
              :pending="isRowPending(topTrackRowKey(track))"
              :disabled="!track.url"
              @play="handleTopTrackTap(track)"
              @pause="handleTopTrackTap(track)"
              @play-next="handleTopTrackAddToQueue(track, 'next')"
              @add-to-queue="handleTopTrackAddToQueue(track, 'end')"
            />
          </li>
        </ol>
      </section>

      <!-- Sort buttons -->
      <div
        v-if="data.localAlbums.length > 0 || data.tidalAlbums.length > 0"
        class="mb-4 flex flex-wrap items-center gap-2"
      >
        <span class="text-xs font-medium uppercase tracking-wide text-text-faint">
          {{ t('artist.sortLabel') }}
        </span>
        <button
          type="button"
          data-testid="artist-sort-year"
          :class="chipClass(albumSort === 'year')"
          @click="setAlbumSort('year')"
        >
          {{ t('artist.sort.year') }}
        </button>
        <button
          type="button"
          data-testid="artist-sort-popularity"
          :class="chipClass(albumSort === 'popularity')"
          @click="setAlbumSort('popularity')"
        >
          {{ t('artist.sort.popularity') }}
        </button>
        <button
          type="button"
          data-testid="artist-sort-title"
          :class="chipClass(albumSort === 'title')"
          @click="setAlbumSort('title')"
        >
          {{ t('artist.sort.title') }}
        </button>
      </div>

      <!-- Empty state — both sections empty -->
      <div
        v-if="data.localAlbums.length === 0 && data.tidalAlbums.length === 0"
        class="flex h-48 items-center justify-center"
        data-testid="no-albums-message"
      >
        <p class="wrap-anywhere text-text-faint">
          {{ t('artist.localEmpty').replace('{name}', artistName) }}
        </p>
      </div>

      <!-- In your library section -->
      <section v-if="data.localAlbums.length > 0" class="mb-10" data-testid="local-section">
        <h2 class="mb-4 text-xl font-semibold text-text-body">{{ t('artist.localHeading') }}</h2>
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          <button
            v-for="album in sortedLocalAlbums"
            :key="album.id"
            type="button"
            class="flex cursor-pointer flex-col items-start gap-2 rounded-lg p-2 text-left hover:bg-surface-hover"
            data-testid="local-album-item"
            @click="handleLocalAlbumClick(album)"
          >
            <div class="relative aspect-square w-full overflow-hidden rounded-lg bg-surface-sunken">
              <img
                v-if="album.coverArtUrl && !coverErrors[album.id]"
                :src="album.coverArtUrl"
                alt=""
                class="h-full w-full object-cover"
                data-testid="album-cover"
                @error="onCoverError(album.id)"
              />
              <div
                v-else
                class="flex h-full w-full items-center justify-center text-2xl text-text-faint"
              >
                ♪
              </div>
            </div>
            <div class="w-full">
              <p class="truncate text-sm font-medium text-text" data-testid="album-title">
                {{ album.title }}
              </p>
              <p class="truncate text-xs text-text-faint">{{ album.artist }}</p>
            </div>
          </button>
        </div>
      </section>

      <!-- On Tidal section -->
      <section v-if="data.tidalAlbums.length > 0" class="mb-10" data-testid="tidal-section">
        <h2 class="mb-4 text-xl font-semibold text-text-body">{{ t('artist.tidalHeading') }}</h2>
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          <button
            v-for="album in sortedTidalAlbums"
            :key="album.id"
            type="button"
            class="flex cursor-pointer flex-col items-start gap-2 rounded-lg p-2 text-left hover:bg-surface-hover"
            data-testid="tidal-album-item"
            @click="handleTidalAlbumClick(album)"
          >
            <div class="relative aspect-square w-full overflow-hidden rounded-lg bg-surface-sunken">
              <img
                v-if="album.coverArtUrl && !coverErrors[album.id]"
                :src="album.coverArtUrl"
                alt=""
                class="h-full w-full object-cover"
                data-testid="album-cover"
                @error="onCoverError(album.id)"
              />
              <div
                v-else
                class="flex h-full w-full items-center justify-center text-2xl text-text-faint"
              >
                ♪
              </div>
            </div>
            <div class="w-full">
              <p class="truncate text-sm font-medium text-text" data-testid="album-title">
                {{ album.title }}
              </p>
              <p class="truncate text-xs text-text-faint">{{ album.artist }}</p>
            </div>
          </button>
        </div>
      </section>

      <!-- Similar artists section -->
      <SimilarArtistGrid :artists="similarArtists" @select="handleSimilarArtistClick" />
    </div>
  </div>
</template>
