<script setup lang="ts">
import { SKELETON_CLASS } from '@/platform/ui/skeleton'
</script>

<template>
  <div class="mt-2 space-y-2" aria-hidden="true">
    <div :class="[SKELETON_CLASS, 'h-4 w-48 rounded']" />
    <div :class="[SKELETON_CLASS, 'h-3 w-full rounded']" />
    <div :class="[SKELETON_CLASS, 'h-3 w-3/4 rounded']" />
  </div>
</template>
