<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import { BUTTON_BASE_CLASS } from '@/platform/ui/buttons'
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'
import TrackRowSkeleton from '@/ui/TrackRowSkeleton.vue'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly hasYear?: boolean
}>()

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const ROW_COUNT = 8

const BUTTONS = [
  { label: 'home.playAlbum', borderClass: '' },
  { label: 'home.addAlbumToQueueButton', borderClass: 'border border-transparent' },
] as const
</script>

<template>
  <div data-testid="album-detail-skeleton">
    <div class="mb-8 flex flex-col items-center gap-6 md:flex-row md:items-start">
      <div
        data-testid="skeleton-cover"
        :class="[SKELETON_CLASS, 'h-50 w-50 flex-shrink-0 rounded-xl md:h-75 md:w-75']"
      />
      <div data-testid="skeleton-metadata" class="flex min-w-0 flex-col gap-3 overflow-hidden">
        <SkeletonTextLine data-testid="skeleton-album-title" size="2xl" bar-class="w-52" />
        <SkeletonTextLine
          data-testid="skeleton-artist"
          class="min-h-11"
          size="lg"
          bar-class="w-32"
        />
        <SkeletonTextLine v-if="hasYear" data-testid="skeleton-year" size="sm" bar-class="w-10" />
        <SkeletonTextLine size="sm" bar-class="w-16" />
        <div data-testid="skeleton-actions" class="flex gap-2">
          <div
            v-for="{ label, borderClass } in BUTTONS"
            :key="label"
            data-testid="skeleton-button"
            :class="[BUTTON_BASE_CLASS, SKELETON_CLASS, 'mt-2', borderClass]"
          >
            <span class="h-5 w-5" />
            <span class="invisible">{{ t(label) }}</span>
          </div>
        </div>
      </div>
    </div>
    <div class="space-y-1">
      <TrackRowSkeleton v-for="index in ROW_COUNT" :key="index" has-badge has-duration />
    </div>
  </div>
</template>
