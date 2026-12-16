<script setup lang="ts">
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly hasBadge?: boolean
  readonly hasDuration?: boolean
}>()
</script>

<template>
  <div
    data-testid="skeleton-row"
    class="flex items-center gap-1 rounded-lg border-l-4 border-transparent pr-1"
  >
    <div class="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 py-2">
      <SkeletonTextLine
        data-testid="skeleton-number"
        class="w-6 shrink-0 justify-end"
        size="sm"
        bar-class="w-3"
      />
      <div class="min-w-0 flex-1">
        <SkeletonTextLine data-testid="skeleton-title" size="sm" bar-class="w-3/5" />
        <div data-testid="skeleton-details" class="mt-0.5 flex min-w-0 items-center gap-1.5">
          <SkeletonTextLine class="w-1/4" size="xs" bar-class="w-full" />
          <div
            v-if="hasBadge"
            data-testid="skeleton-badge"
            :class="[SKELETON_CLASS, 'h-5 w-24 shrink-0 rounded-full']"
          />
        </div>
      </div>
      <SkeletonTextLine
        v-if="hasDuration"
        data-testid="skeleton-duration"
        class="shrink-0"
        size="xs"
        bar-class="w-7"
      />
    </div>
    <div data-testid="skeleton-add-space" class="h-11 w-11 shrink-0" />
  </div>
</template>
