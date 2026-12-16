<script setup lang="ts">
import { ref, useId, useTemplateRef } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import type { LibraryAlbum } from '@/domains/library/core/types'
import type { MessageKey } from '@/i18n'
import { CHIP_ROW_EDGE_BLEED_CLASS } from '@/platform/ui/chips'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'

defineProps<{
  readonly albums: readonly LibraryAlbum[]
  readonly isLoading: boolean
}>()

const emit = defineEmits<{
  (event: 'select', albumId: string): void
}>()

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const headingId = useId()
const scroller = useTemplateRef<HTMLUListElement>('scroller')

const failedCovers = ref<readonly string[]>([])
const hasCover = ({ coverArtUrl }: LibraryAlbum): boolean =>
  coverArtUrl !== '' && !failedCovers.value.includes(coverArtUrl)
const markCoverFailed = ({ coverArtUrl }: LibraryAlbum): void => {
  failedCovers.value = [...failedCovers.value, coverArtUrl]
}

const PLACEHOLDER_COUNT = 5
const ROW_CLASS = `${CHIP_ROW_EDGE_BLEED_CLASS} flex gap-3`
// Shares of the row, not fixed widths: they cut a tile at the edge at every width.
const TILE_CLASS = 'w-[42%] shrink-0 sm:w-[28%] xl:w-[20.5%]'
const COVER_CLASS = 'block aspect-square w-full overflow-hidden rounded-lg'

// Browsers leave a half visible tile where it is; moving it on a tap would pull it from under the finger.
const revealKeyboardFocus = ({ currentTarget }: FocusEvent): void => {
  if (currentTarget instanceof HTMLElement && currentTarget.matches(':focus-visible')) {
    currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}

defineExpose({ scroller })
</script>

<template>
  <section data-testid="recently-added" class="mt-4" :aria-labelledby="headingId">
    <h2 :id="headingId" class="mb-4 text-lg font-semibold text-neutral-900">
      {{ t('home.recentlyAdded') }}
    </h2>

    <div
      v-if="isLoading"
      data-testid="recently-added-placeholders"
      aria-hidden="true"
      :class="[ROW_CLASS, 'overflow-hidden']"
    >
      <div
        v-for="index in PLACEHOLDER_COUNT"
        :key="index"
        data-testid="recently-added-placeholder"
        :class="TILE_CLASS"
      >
        <span :class="[COVER_CLASS, SKELETON_CLASS]" />
        <span class="mt-2 flex h-5 items-center">
          <span :class="[SKELETON_CLASS, 'h-3 w-3/4 rounded']" />
        </span>
        <span class="flex h-4 items-center">
          <span :class="[SKELETON_CLASS, 'h-2.5 w-1/2 rounded']" />
        </span>
      </div>
    </div>

    <ul
      v-else
      ref="scroller"
      data-testid="recently-added-list"
      :class="[
        ROW_CLASS,
        'scroll-px-4 overflow-x-auto overflow-y-hidden overscroll-x-contain sm:scroll-px-0',
      ]"
    >
      <li v-for="album in albums" :key="album.id" :class="TILE_CLASS">
        <button
          type="button"
          data-testid="recently-added-album"
          class="block w-full rounded-lg text-left -outline-offset-2 hover:bg-neutral-50"
          @focus="revealKeyboardFocus"
          @click="emit('select', album.id)"
        >
          <span :class="[COVER_CLASS, 'bg-gradient-to-br from-accent-400 to-accent-600']">
            <img
              v-if="hasCover(album)"
              :src="album.coverArtUrl"
              alt=""
              loading="lazy"
              data-testid="recently-added-cover"
              class="h-full w-full object-cover"
              @error="markCoverFailed(album)"
            />
            <span
              v-else
              data-testid="recently-added-cover-fallback"
              class="flex h-full w-full items-center justify-center"
            >
              <svg
                class="h-16 w-16 text-white opacity-80"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
                />
              </svg>
            </span>
          </span>
          <span
            data-testid="recently-added-title"
            class="mt-2 block truncate text-sm font-semibold text-neutral-900"
          >
            {{ album.title }}
          </span>
          <span data-testid="recently-added-artist" class="block truncate text-xs text-neutral-500">
            {{ album.artist }}
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>
