<script setup lang="ts">
/**
 * AlbumActionButtons Component
 *
 * Renders the Play, Add-to-Queue and Go-to-Artist action buttons for an
 * album result row. The parent is responsible for providing the correct
 * handler functions.
 */
import { computed } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from '@/platform/ui/buttons'

interface Props {
  albumId: string
  albumTitle: string
  albumArtist: string
  playState: 'idle' | 'success' | 'error'
  queueState: 'idle' | 'success' | 'error'
  showGoToArtist?: boolean
  size?: 'compact' | 'large'
}

const props = withDefaults(defineProps<Props>(), {
  showGoToArtist: false,
  size: 'compact',
})

interface Emits {
  (event: 'play'): void
  (event: 'add-to-queue'): void
  (event: 'go-to-artist'): void
}

const emit = defineEmits<Emits>()

const i18n = useI18nStore()
// Reading `i18n.t` per call (rather than capturing it once) is what keeps the
// labels reactive to a language switch.
const t = (key: import('@/i18n').MessageKey): string => i18n.t(key)

const addToQueueAriaLabel = computed(() =>
  t('home.addAlbumToQueue').replace('{title}', props.albumTitle),
)

// The visible button captions stay `home.playAlbum` / `home.goToArtist`; the
// accessible names need their own keys because German separates the title with
// a colon, which appending to the caption cannot express.
const playAriaLabel = computed(() => t('home.playAlbumAria').replace('{title}', props.albumTitle))

const goToArtistAriaLabel = computed(() =>
  t('home.goToArtistAria').replace('{name}', props.albumArtist),
)

// 'large' is the always-labelled variant with a filled Play button, used by the album
// detail page's hero CTA; 'compact' (default) is for dense search-results rows: Play is
// not filled and loses its label below `sm:`, Queue is icon-only.
const isLarge = computed(() => props.size === 'large')

// Test-id parametrization by albumId only makes sense in 'compact' mode, where many
// album rows (each with their own Play/Queue/Go-to-artist buttons) can be on the page
// at once — the id disambiguates which row's button matched. 'large' is only ever used
// once per page (the single hero album on AlbumDetailView), so it keeps stable, bare
// ids instead: e2e journeys (album-play.spec.ts, library-play.spec.ts) navigate to that
// page and assert on the bare `play-album-button` id, which regressed when this
// component was introduced to replace AlbumDetailView's old hand-rolled hero button.
const playButtonTestId = computed(() =>
  isLarge.value ? 'play-album-button' : `play-album-button-${props.albumId}`,
)
const queueButtonTestId = computed(() =>
  isLarge.value ? 'add-album-to-queue-button' : `add-album-to-queue-button-${props.albumId}`,
)
const goToArtistTestId = computed(() =>
  isLarge.value ? 'go-to-artist-button' : `go-to-artist-button-${props.albumId}`,
)

const wrapperClasses = computed(() => (isLarge.value ? 'flex gap-2' : 'flex gap-2 sm:ml-4'))

const playButtonClasses = computed(() =>
  isLarge.value ? [BUTTON_PRIMARY_CLASS, 'mt-2'] : BUTTON_SECONDARY_CLASS,
)

const playLabelClasses = computed(() => (isLarge.value ? '' : 'hidden sm:inline'))

const queueButtonClasses = computed(() =>
  isLarge.value ? [BUTTON_SECONDARY_CLASS, 'mt-2'] : ICON_BUTTON_CLASS,
)
</script>

<template>
  <div :class="wrapperClasses">
    <button
      :data-testid="playButtonTestId"
      type="button"
      :class="playButtonClasses"
      :aria-label="playAriaLabel"
      @click.stop="emit('play')"
    >
      <svg
        v-if="props.playState === 'success'"
        :class="['h-5 w-5', isLarge ? 'text-white' : 'text-success']"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
      </svg>
      <svg
        v-else-if="props.playState === 'error'"
        :class="['h-5 w-5', isLarge ? 'text-error/30' : 'text-error']"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M6 18L18 6M6 6l12 12"
        />
      </svg>
      <svg
        v-else
        class="h-5 w-5"
        fill="currentColor"
        viewBox="0 0 24 24"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path d="M8 5v14l11-7z" />
      </svg>
      <span data-testid="play-album-text" :class="playLabelClasses">{{ t('home.playAlbum') }}</span>
    </button>

    <button
      :data-testid="queueButtonTestId"
      type="button"
      :class="queueButtonClasses"
      :aria-label="addToQueueAriaLabel"
      @click.stop="emit('add-to-queue')"
    >
      <svg
        v-if="props.queueState === 'success'"
        class="h-5 w-5 text-success"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
      </svg>
      <svg
        v-else-if="props.queueState === 'error'"
        data-testid="add-album-to-queue-error"
        class="h-5 w-5 text-error"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M6 18L18 6M6 6l12 12"
        />
      </svg>
      <svg
        v-else
        class="h-5 w-5"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
      </svg>
      <span v-if="isLarge" data-testid="add-album-to-queue-text">{{
        t('home.addAlbumToQueueButton')
      }}</span>
    </button>

    <span v-if="props.showGoToArtist && props.albumArtist" class="hidden sm:contents">
      <button
        :data-testid="goToArtistTestId"
        type="button"
        :class="BUTTON_SECONDARY_CLASS"
        :aria-label="goToArtistAriaLabel"
        @click.stop="emit('go-to-artist')"
      >
        {{ t('home.goToArtist') }}
      </button>
    </span>
  </div>
</template>
