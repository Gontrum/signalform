<script setup lang="ts">
import type { ArtistByNameAlbum } from '../core/types'

interface Props {
  readonly heading: string
  readonly albums: ReadonlyArray<ArtistByNameAlbum>
  readonly coverErrors: Readonly<Record<string, boolean>>
  readonly itemTestId: string
}

defineProps<Props>()

defineEmits<{
  select: [album: ArtistByNameAlbum]
  coverError: [albumId: string]
}>()
</script>

<template>
  <section v-if="albums.length > 0" class="mb-10">
    <h2 class="mb-4 text-xl font-semibold text-text-body">{{ heading }}</h2>
    <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
      <button
        v-for="album in albums"
        :key="album.id"
        type="button"
        class="flex cursor-pointer flex-col items-start gap-2 rounded-lg p-2 text-left hover:bg-surface-hover"
        :data-testid="itemTestId"
        @click="$emit('select', album)"
      >
        <div class="relative aspect-square w-full overflow-hidden rounded-lg bg-surface-sunken">
          <img
            v-if="album.coverArtUrl && !coverErrors[album.id]"
            :src="album.coverArtUrl"
            alt=""
            class="h-full w-full object-cover"
            data-testid="album-cover"
            @error="$emit('coverError', album.id)"
          />
          <div
            v-else
            class="flex h-full w-full items-center justify-center text-2xl text-text-faint"
          >
            ♪
          </div>
        </div>
        <div class="w-full">
          <p class="truncate text-sm font-medium text-text" data-testid="album-title">
            {{ album.title }}
          </p>
          <p class="truncate text-xs text-text-faint">{{ album.artist }}</p>
        </div>
      </button>
    </div>
  </section>
</template>
