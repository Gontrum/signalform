<script setup lang="ts">
import { computed } from 'vue'
import Banner from '@/ui/Banner.vue'
import AlbumGridSkeleton from '@/ui/AlbumGridSkeleton.vue'
import LoadingArea from '@/ui/LoadingArea.vue'
import LoadingSpinner from '@/ui/LoadingSpinner.vue'
import EmptyState from '@/ui/EmptyState.vue'
import QualityBadge from '@/ui/QualityBadge.vue'
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import type { TagAlbum } from '../shell/useTagAlbums'
import type { TagAlbumsErrorKind } from '../core/error'

const props = defineProps<{
  readonly status: 'loading' | 'success' | 'error'
  readonly errorKind: TagAlbumsErrorKind | null
  readonly albums: readonly TagAlbum[]
  readonly hasMore: boolean
  readonly isLoadingMore: boolean
  readonly resolvingKey: string | null
}>()

const emit = defineEmits<{
  (event: 'load-more'): void
  (event: 'retry'): void
  (event: 'album-click', album: TagAlbum, key: string): void
}>()

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const ERROR_KEYS: Record<TagAlbumsErrorKind, MessageKey> = {
  discogs: 'tags.errorDiscogs',
  'discogs-config': 'tags.errorDiscogsConfig',
  other: 'tags.errorGeneric',
}

const errorMessage = computed(() =>
  props.errorKind === null ? '' : t(ERROR_KEYS[props.errorKind]),
)

// TagAlbum carries no id of its own (it is a Discogs candidate, not a library
// row) — artist+title is unique within one page, and the index guards the
// unlikely case of Discogs sending the same release twice.
const albumKey = (album: TagAlbum, index: number): string =>
  `${album.artist}::${album.title}::${index}`
</script>

<template>
  <div>
    <LoadingArea v-if="status === 'loading'" data-testid="loading-state">
      <AlbumGridSkeleton>
        <SkeletonTextLine class="mt-2" size="sm" bar-class="w-3/4" />
        <SkeletonTextLine size="sm" bar-class="w-1/2" />
        <SkeletonTextLine size="xs" bar-class="w-8" />
        <div :class="[SKELETON_CLASS, 'mt-1 h-5 w-14 rounded-full']" />
      </AlbumGridSkeleton>
    </LoadingArea>

    <Banner v-else-if="status === 'error'" variant="error" class="my-4" data-testid="error-state">
      {{ errorMessage }}
      <template #action>
        <button
          type="button"
          data-testid="tag-albums-retry"
          class="min-h-11 px-2 text-xs font-medium text-error-content underline"
          @click="emit('retry')"
        >
          {{ t('common.tryAgain') }}
        </button>
      </template>
    </Banner>

    <div v-else-if="albums.length === 0" data-testid="empty-state" class="py-20">
      <EmptyState :title="t('tags.emptyTitle')" :subtitle="t('tags.emptyDescription')">
        <template #icon>
          <svg
            class="h-12 w-12 md:h-14 md:w-14 lg:h-20 lg:w-20 text-neutral-500"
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

    <div v-else>
      <ul data-testid="tag-albums-grid" class="grid grid-cols-2 gap-6 lg:grid-cols-3 lg:gap-8">
        <li
          v-for="(album, index) in albums"
          :key="albumKey(album, index)"
          data-testid="tag-album-item"
        >
          <button
            type="button"
            data-testid="tag-album-card"
            :aria-busy="resolvingKey === albumKey(album, index)"
            :disabled="resolvingKey === albumKey(album, index)"
            class="block w-full rounded-lg text-left cursor-pointer -outline-offset-2 hover:bg-neutral-50 disabled:cursor-wait"
            @click="emit('album-click', album, albumKey(album, index))"
          >
            <div
              data-testid="tag-album-cover"
              class="mb-2 flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-neutral-100"
              :class="resolvingKey === albumKey(album, index) ? 'relative' : ''"
            >
              <img
                :src="album.coverArtUrl"
                alt=""
                loading="lazy"
                class="h-full w-full object-cover"
                :class="resolvingKey === albumKey(album, index) ? 'opacity-50' : ''"
              />
              <span
                v-if="resolvingKey === albumKey(album, index)"
                data-testid="tag-album-resolving"
                class="absolute inset-0 flex items-center justify-center"
              >
                <LoadingSpinner size="sm" color="accent-border-strong" :announce="false" />
              </span>
            </div>

            <p data-testid="tag-album-title" class="truncate text-sm font-medium text-neutral-900">
              {{ album.title }}
            </p>
            <p data-testid="tag-album-artist" class="truncate text-sm text-neutral-600">
              {{ album.artist }}
            </p>
            <p v-if="album.year" data-testid="tag-album-year" class="text-xs text-neutral-500">
              {{ album.year }}
            </p>
          </button>

          <div class="mt-1 flex min-h-5 flex-wrap gap-1">
            <QualityBadge :source="album.source" />
          </div>
        </li>
      </ul>

      <div v-if="hasMore" class="mt-6 flex justify-center">
        <button
          type="button"
          data-testid="tag-albums-load-more"
          :disabled="isLoadingMore"
          class="min-h-11 rounded-lg border border-neutral-200 px-6 text-sm font-medium text-neutral-600 transition-colors -outline-offset-2 hover:border-neutral-300 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
          @click="emit('load-more')"
        >
          {{ isLoadingMore ? t('home.loading') : t('tags.loadMore') }}
        </button>
      </div>
    </div>
  </div>
</template>
