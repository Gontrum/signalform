<script setup lang="ts">
import { SKELETON_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly size: '2xl' | 'lg' | 'sm' | 'xs'
  readonly barClass: string
}>()

const LINE_CLASS = { '2xl': 'h-8', lg: 'h-7', sm: 'h-5', xs: 'h-4' } as const
const BAR_CLASS = { '2xl': 'h-5', lg: 'h-4', sm: 'h-3', xs: 'h-2.5' } as const
</script>

<template>
  <div :class="['flex items-center', LINE_CLASS[size]]">
    <div :class="[SKELETON_CLASS, 'rounded', BAR_CLASS[size], barClass]" />
  </div>
</template>
