<script setup lang="ts">
import TrackRowSkeleton from '@/ui/TrackRowSkeleton.vue'

const ROW_COUNT = 15
</script>

<template>
  <div class="space-y-1" aria-hidden="true">
    <TrackRowSkeleton v-for="index in ROW_COUNT" :key="index" />
  </div>
</template>
