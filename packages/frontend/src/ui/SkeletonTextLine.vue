<script setup lang="ts">
import { SKELETON_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly size: 'sm' | 'xs'
  readonly barClass: string
}>()

const LINE_CLASS = { sm: 'h-5', xs: 'h-4' } as const
const BAR_CLASS = { sm: 'h-3', xs: 'h-2.5' } as const
</script>

<template>
  <div :class="['flex items-center', LINE_CLASS[size]]">
    <div :class="[SKELETON_CLASS, 'rounded', BAR_CLASS[size], barClass]" />
  </div>
</template>
