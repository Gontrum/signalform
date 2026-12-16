<script setup lang="ts">
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly hasHeading?: boolean
}>()

const ROW_COUNT = 12
</script>

<template>
  <div data-testid="album-list-skeleton" class="flex flex-col divide-y divide-border-subtle">
    <div v-if="hasHeading" data-testid="skeleton-heading" class="pb-1 pt-4">
      <SkeletonTextLine size="sm" bar-class="w-12" />
    </div>
    <div
      v-for="index in ROW_COUNT"
      :key="index"
      data-testid="skeleton-row"
      class="flex items-center gap-2 p-3 sm:gap-4"
    >
      <div
        data-testid="skeleton-cover"
        :class="[SKELETON_CLASS, 'h-12 w-12 flex-shrink-0 rounded']"
      />
      <div class="min-w-0 flex-1">
        <SkeletonTextLine size="sm" bar-class="w-3/5" />
        <SkeletonTextLine size="xs" bar-class="w-2/5" />
      </div>
      <SkeletonTextLine class="w-12 flex-shrink-0 justify-end" size="xs" bar-class="w-7" />
      <div class="h-11 w-11 flex-shrink-0" />
      <div class="h-11 w-11 flex-shrink-0" />
    </div>
  </div>
</template>
