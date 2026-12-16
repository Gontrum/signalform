<script setup lang="ts">
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)
</script>

<template>
  <div>
    <p role="status" class="sr-only">{{ t('home.loading') }}</p>
    <div aria-hidden="true">
      <slot />
    </div>
  </div>
</template>
