<script setup lang="ts">
import { SKELETON_CLASS, SKELETON_ON_IMAGE_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly onImage?: boolean
}>()
</script>

<template>
  <div class="mt-2 space-y-2" aria-hidden="true">
    <div :class="[onImage ? SKELETON_ON_IMAGE_CLASS : SKELETON_CLASS, 'h-4 w-48 rounded']" />
    <div :class="[onImage ? SKELETON_ON_IMAGE_CLASS : SKELETON_CLASS, 'h-3 w-full rounded']" />
    <div :class="[onImage ? SKELETON_ON_IMAGE_CLASS : SKELETON_CLASS, 'h-3 w-3/4 rounded']" />
  </div>
</template>
