<script setup lang="ts">
import { BUTTON_BASE_CLASS } from '@/platform/ui/buttons'
import { CHIP_CLASS } from '@/platform/ui/chips'
import { SKELETON_CLASS, SKELETON_ON_IMAGE_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly label: string
  readonly shape: 'primary' | 'secondary' | 'chip'
  readonly hasIcon?: boolean
  readonly onImage?: boolean
}>()

const SHAPE_CLASS = {
  primary: BUTTON_BASE_CLASS,
  secondary: `${BUTTON_BASE_CLASS} border border-transparent`,
  chip: `${CHIP_CLASS} border-transparent`,
} as const
</script>

<template>
  <div
    data-testid="skeleton-button"
    :class="[
      SHAPE_CLASS[shape],
      onImage ? SKELETON_ON_IMAGE_CLASS : SKELETON_CLASS,
      'transition-none!',
    ]"
  >
    <span v-if="hasIcon" data-testid="skeleton-icon" class="h-5 w-5" />
    <span data-testid="skeleton-label" class="invisible">{{ label }}</span>
  </div>
</template>
