<script setup lang="ts">
import AlbumGridSkeleton from '@/ui/AlbumGridSkeleton.vue'
import SkeletonTextLine from '@/ui/SkeletonTextLine.vue'

defineProps<{
  readonly hasHeading?: boolean
}>()
</script>

<template>
  <AlbumGridSkeleton :has-heading="hasHeading">
    <div class="mt-2 px-1">
      <SkeletonTextLine size="sm" bar-class="w-3/4" />
      <SkeletonTextLine size="xs" bar-class="w-1/2" />
    </div>
  </AlbumGridSkeleton>
</template>
