<script setup lang="ts">
import { computed, onMounted, useTemplateRef } from 'vue'
import { isTidalAlbumId } from '@signalform/shared'
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import LoadingArea from '@/ui/LoadingArea.vue'
import PageHeader from '@/ui/PageHeader.vue'
import TrackRow from '@/ui/TrackRow.vue'
import AlbumActionButtons from '@/domains/search/ui/AlbumActionButtons.vue'
import { buildCountLabel } from '@/domains/enrichment/core/service'
import { useTrackRowPlayback } from '@/domains/playback/shell/useTrackRowPlayback'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'
import AlbumDetailSkeleton from './AlbumDetailSkeleton.vue'
import { useAlbumDetailView } from '../shell/useAlbumDetailView'
import type { AlbumTrack } from '../core/types'

const i18n = useI18nStore()

const t = (key: MessageKey): string => i18n.t(key)

// Read per call like `t`: the language lands after setup, and the host default
// would otherwise group 1,234,567 into an otherwise German page.
const locale = (): string => i18n.currentLanguage

const {
  albumId,
  status,
  album,
  errorMessage,
  coverError,
  enrichment,
  albumEnrichmentLoading,
  albumEnrichmentError,
  queueSuccessUrls,
  queueErrorUrls,
  albumQueueSuccessFlag,
  albumQueueErrorFlag,
  albumQueueKey,
  onCoverError,
  handlePlayAlbum,
  handlePlayFromTrack,
  handlePlayOnlyTrack,
  handleAddTrackToQueue,
  handleAddAlbumToQueue,
  handleArtistClick,
} = useAlbumDetailView()

const header = useTemplateRef<InstanceType<typeof PageHeader>>('header')

onMounted(() => {
  header.value?.focusTitle()
})

const { rowState, isRowPending, tapRow } = useTrackRowPlayback()

const handleTrackTap = (track: AlbumTrack, index: number): void => {
  tapRow({ key: String(index), url: track.url, play: () => void handlePlayFromTrack(index) })
}

const trackQueueState = (url: string): 'idle' | 'success' | 'error' => {
  if (queueSuccessUrls.items.value.has(url)) {
    return 'success'
  }
  return queueErrorUrls.items.value.has(url) ? 'error' : 'idle'
}

const trackCountLabel = (count: number): string =>
  buildCountLabel(count, t('album.trackCountOne'), t('album.trackCountOther'), locale())

const listenersLabel = (count: number): string =>
  buildCountLabel(count, t('enrichment.listenersOne'), t('enrichment.listenersOther'), locale())

const playsLabel = (count: number): string =>
  buildCountLabel(count, t('enrichment.playsOne'), t('enrichment.playsOther'), locale())

const albumQueueButtonState = computed<'idle' | 'success' | 'error'>(() =>
  albumQueueErrorFlag.items.value.has(albumQueueKey)
    ? 'error'
    : albumQueueSuccessFlag.items.value.has(albumQueueKey)
      ? 'success'
      : 'idle',
)
</script>

<template>
  <div class="h-full min-h-0 overflow-y-auto bg-surface" data-testid="album-detail-view">
    <PageHeader ref="header" :title="album?.title ?? t('album.titleFallback')" :show-back="true" />

    <div class="@container px-4 py-4 sm:px-6">
      <!-- Loading state -->
      <LoadingArea v-if="status === 'loading'" data-testid="loading-state">
        <AlbumDetailSkeleton :has-year="!isTidalAlbumId(albumId)" />
      </LoadingArea>

      <!-- Error: Not Found -->
      <div
        v-else-if="status === 'error-not-found'"
        data-testid="error-not-found"
        class="py-20 text-center wrap-anywhere text-text-faint"
      >
        <p class="text-lg">
          {{ t('album.errorNotFoundTitle') }}
        </p>
        <p class="text-sm">
          {{ t('album.errorNotFoundMessage') }}
        </p>
        <p v-if="errorMessage" class="mt-1 text-xs">
          {{ errorMessage }}
        </p>
      </div>

      <!-- Error: Server -->
      <div
        v-else-if="status === 'error-server'"
        data-testid="error-server"
        class="py-20 text-center wrap-anywhere text-text-faint"
      >
        <p class="text-lg">
          {{ t('album.enrichment.error.unavailable') }}
        </p>
        <p class="text-sm">
          {{ errorMessage }}
        </p>
      </div>

      <!-- Success -->
      <div v-else-if="status === 'success' && album" data-testid="album-detail-content">
        <!-- Header: cover + metadata + play album button -->
        <div class="mb-8 flex flex-col items-center gap-6 @2xl:flex-row @2xl:items-start">
          <!-- Album Cover -->
          <div
            data-testid="album-cover"
            class="h-50 w-50 flex-shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-cover-from to-cover-to shadow-lg @2xl:h-75 @2xl:w-75"
          >
            <img
              v-if="album.coverArtUrl && !coverError"
              :src="album.coverArtUrl"
              alt=""
              data-testid="album-cover-image"
              class="h-full w-full object-cover"
              loading="lazy"
              @error="onCoverError"
            />
            <div v-else class="flex h-full w-full items-center justify-center">
              <svg
                data-testid="album-cover-fallback"
                class="h-20 w-20 text-white opacity-80"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
                />
              </svg>
            </div>
          </div>

          <!-- Album metadata + Play Album -->
          <div class="flex max-w-full min-w-0 flex-col gap-3">
            <h1 data-testid="album-title" class="text-2xl font-bold wrap-anywhere text-text">
              {{ album.title }}
            </h1>
            <!-- Artist always clickable: navigates to unified-artist view by name,
               or to Tidal artist-detail when tidalArtistId is known -->
            <button
              type="button"
              data-testid="artist-link-button"
              class="min-h-11 text-left text-lg wrap-anywhere text-accent hover:text-accent-strong hover:underline"
              @click="handleArtistClick"
            >
              {{ album.artist }}
            </button>
            <p v-if="album.releaseYear" data-testid="album-year" class="text-sm text-text-faint">
              {{ album.releaseYear }}
            </p>
            <p data-testid="album-track-count" class="text-sm text-text-faint">
              {{ trackCountLabel(album.tracks.length) }}
            </p>

            <AlbumActionButtons
              size="large"
              :album-id="album.id"
              :album-title="album.title"
              :album-artist="album.artist"
              play-state="idle"
              :queue-state="albumQueueButtonState"
              @play="handlePlayAlbum"
              @play-next="handleAddAlbumToQueue('next')"
              @add-to-queue="handleAddAlbumToQueue('end')"
            />
          </div>
        </div>

        <!-- Tracklist -->
        <ol data-testid="tracklist" class="space-y-1">
          <li v-for="(track, index) in album.tracks" :key="track.id">
            <TrackRow
              :title="track.title"
              :artist="track.artist"
              :track-number="track.trackNumber"
              :quality="track.audioQuality"
              :duration-seconds="track.duration"
              :current-state="rowState(track.url)"
              :queue-state="trackQueueState(track.url)"
              :pending="isRowPending(String(index))"
              :disabled="!track.url"
              offers-play-only
              @play="handleTrackTap(track, index)"
              @pause="handleTrackTap(track, index)"
              @play-next="handleAddTrackToQueue(track.url, 'next')"
              @add-to-queue="handleAddTrackToQueue(track.url, 'end')"
              @play-only="handlePlayOnlyTrack(index)"
            />
          </li>
        </ol>

        <!-- Album enrichment skeleton -->
        <div
          v-if="status === 'success' && albumEnrichmentLoading"
          data-testid="album-enrichment-skeleton"
          class="mt-8 space-y-2"
        >
          <div :class="[SKELETON_CLASS, 'h-4 w-48 rounded']" />
          <div :class="[SKELETON_CLASS, 'h-3 w-full rounded']" />
        </div>

        <!-- Album enrichment heading + error / content -->
        <div
          v-if="enrichment || albumEnrichmentError.kind !== 'none'"
          data-testid="album-enrichment-block-wrapper"
          class="mt-8"
        >
          <h2
            data-testid="album-enrichment-heading"
            class="mb-2 text-sm font-semibold uppercase tracking-wide text-text-muted"
          >
            {{ t('album.enrichment.heading') }}
          </h2>

          <!-- Error messages -->
          <p
            v-if="albumEnrichmentError.kind === 'not-found'"
            data-testid="album-enrichment-error-not-found"
            class="text-sm text-text-faint mb-2"
          >
            {{ t('album.enrichment.error.notFound') }}
          </p>
          <p
            v-else-if="albumEnrichmentError.kind === 'unavailable'"
            data-testid="album-enrichment-error-unavailable"
            class="text-sm text-text-faint mb-2"
          >
            {{ t('album.enrichment.error.unavailable') }}
          </p>

          <!-- Enrichment content -->
          <div v-else-if="enrichment" data-testid="enrichment-block">
            <div
              v-if="enrichment.listeners > 0 || enrichment.playcount > 0"
              data-testid="enrichment-stats"
              class="text-sm text-text-faint mt-2"
            >
              {{ listenersLabel(enrichment.listeners) }} ·
              {{ playsLabel(enrichment.playcount) }}
            </div>
            <p
              v-if="enrichment.wiki"
              data-testid="enrichment-wiki"
              class="text-sm text-text-muted leading-relaxed wrap-anywhere mt-2"
            >
              {{ enrichment.wiki }}
            </p>
            <div
              v-if="enrichment.tags.length > 0"
              data-testid="enrichment-tags"
              class="flex flex-wrap gap-2 mt-2"
            >
              <span
                v-for="tag in enrichment.tags"
                :key="tag"
                class="text-xs border border-border rounded-full px-2 py-0.5 wrap-anywhere text-text-muted"
              >
                {{ tag }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
