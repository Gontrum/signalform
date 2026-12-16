<script setup lang="ts">
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'

const ROW_COUNT = 20
</script>

<template>
  <div data-testid="artist-list-skeleton" class="flex flex-col divide-y divide-border-subtle">
    <div v-for="index in ROW_COUNT" :key="index" data-testid="skeleton-row">
      <div class="flex min-h-11 items-center px-3">
        <SkeletonTextLine class="w-full" size="sm" bar-class="w-2/5" />
      </div>
    </div>
  </div>
</template>
