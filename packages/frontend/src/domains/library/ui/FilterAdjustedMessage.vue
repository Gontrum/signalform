<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'
import { filterAdjustedMessageKey } from '../core/service'
import type { FilterField } from '../core/types'

defineProps<{ readonly field: FilterField }>()

const i18nStore = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)
</script>

<template>
  <p
    data-testid="filter-adjusted-message"
    class="text-sm text-neutral-500"
    role="status"
    aria-live="polite"
  >
    {{ t(filterAdjustedMessageKey(field)) }}
  </p>
</template>
