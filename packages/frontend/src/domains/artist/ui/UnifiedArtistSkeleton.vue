<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import ButtonSkeleton from '@/ui/ButtonSkeleton.vue'
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'
import { SKELETON_CLASS, SKELETON_ON_IMAGE_CLASS } from '@/platform/ui/skeleton'
import ArtistHero from './ArtistHero.vue'
import EnrichmentSkeleton from './EnrichmentSkeleton.vue'
import TopTracksSkeleton from './TopTracksSkeleton.vue'

defineProps<{
  readonly artistName: string
  readonly heroImageUrl: string | null
}>()

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const TILE_COUNT = 12

const SORT_LABELS = ['artist.sort.year', 'artist.sort.popularity', 'artist.sort.title'] as const
</script>

<template>
  <div data-testid="unified-artist-skeleton">
    <ArtistHero :hero-image-url="heroImageUrl" test-id="skeleton-hero">
      <template #default="{ hasImage }">
        <div data-testid="skeleton-artist-name" class="text-3xl font-bold wrap-anywhere">
          <span
            :class="[
              hasImage ? SKELETON_ON_IMAGE_CLASS : SKELETON_CLASS,
              'rounded box-decoration-clone',
            ]"
          >
            <span data-testid="skeleton-label" class="invisible">{{ artistName }}</span>
          </span>
        </div>
        <div class="mt-4 flex items-center gap-3">
          <ButtonSkeleton
            :label="t('artist.startRadio')"
            :shape="hasImage ? 'chip' : 'primary'"
            :on-image="hasImage"
          />
        </div>
        <EnrichmentSkeleton :on-image="hasImage" />
      </template>
    </ArtistHero>

    <div class="mb-8">
      <SkeletonTextLine class="mb-3 min-h-11" size="lg" bar-class="w-24" />
      <TopTracksSkeleton />
    </div>

    <div data-testid="skeleton-sort" class="mb-4 flex flex-wrap items-center gap-2">
      <span class="text-xs font-medium uppercase tracking-wide">
        <span :class="[SKELETON_CLASS, 'rounded']">
          <span data-testid="skeleton-label" class="invisible">{{ t('artist.sortLabel') }}</span>
        </span>
      </span>
      <ButtonSkeleton v-for="label in SORT_LABELS" :key="label" :label="t(label)" shape="chip" />
    </div>

    <div class="mb-10">
      <SkeletonTextLine class="mb-4" size="lg" bar-class="w-36" />
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        <div
          v-for="index in TILE_COUNT"
          :key="index"
          data-testid="skeleton-tile"
          class="flex flex-col gap-2 rounded-lg p-2"
        >
          <div
            data-testid="skeleton-cover"
            :class="[SKELETON_CLASS, 'aspect-square w-full rounded-lg']"
          />
          <div>
            <SkeletonTextLine size="sm" bar-class="w-3/4" />
            <SkeletonTextLine size="xs" bar-class="w-1/2" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
