<script setup lang="ts">
import { TAG_VOCABULARY } from '@signalform/shared'
import { CHIP_ROW_FLUSH_CLASS, chipClass } from '@/platform/ui/chips'

const props = defineProps<{
  readonly activeTagId?: string
  readonly label: string
}>()

const emit = defineEmits<{
  (event: 'select', tagId: string | undefined): void
}>()

const toggleTag = (tagId: string): void => {
  emit('select', props.activeTagId === tagId ? undefined : tagId)
}
</script>

<template>
  <div data-testid="tag-chip-row" :class="CHIP_ROW_FLUSH_CLASS" role="group" :aria-label="label">
    <button
      v-for="tag in TAG_VOCABULARY"
      :key="tag.id"
      type="button"
      :data-testid="`tag-chip-${tag.id}`"
      :aria-pressed="activeTagId === tag.id ? 'true' : 'false'"
      :class="chipClass(activeTagId === tag.id)"
      @click="toggleTag(tag.id)"
    >
      {{ tag.label }}
    </button>
  </div>
</template>
