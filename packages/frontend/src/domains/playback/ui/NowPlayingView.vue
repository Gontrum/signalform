<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import NowPlayingPanel from '@/domains/playback/ui/NowPlayingPanel.vue'
import PageHeader from '@/ui/PageHeader.vue'

const i18n = useI18nStore()
const t = (key: import('@/i18n').MessageKey): string => i18n.t(key)

const header = useTemplateRef<InstanceType<typeof PageHeader>>('header')

onMounted(() => {
  header.value?.focusTitle()
})
</script>

<template>
  <main
    data-testid="now-playing-view"
    class="flex h-full min-h-0 flex-col bg-surface pb-[env(safe-area-inset-bottom)]"
  >
    <PageHeader ref="header" :title="t('nowPlaying.title')" show-back back-icon="down" />

    <!-- Panel content -->
    <div data-testid="now-playing-scroller" class="min-h-0 flex-1 overflow-auto">
      <NowPlayingPanel />
    </div>
  </main>
</template>
