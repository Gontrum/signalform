<script setup lang="ts">
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly hasHeading?: boolean
}>()

const TILE_COUNT = 6
</script>

<template>
  <div data-testid="album-grid-skeleton" class="grid grid-cols-2 gap-6 lg:grid-cols-3 lg:gap-8">
    <SkeletonTextLine
      v-if="hasHeading"
      data-testid="skeleton-heading"
      class="col-span-full"
      size="sm"
      bar-class="w-12"
    />
    <div v-for="index in TILE_COUNT" :key="index" data-testid="skeleton-tile">
      <div
        data-testid="skeleton-cover"
        :class="[SKELETON_CLASS, 'aspect-square w-full rounded-lg']"
      />
      <slot />
    </div>
  </div>
</template>
