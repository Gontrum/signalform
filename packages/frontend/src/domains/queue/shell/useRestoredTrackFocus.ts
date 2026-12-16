import { watch } from 'vue'
import type { Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useQueueStore } from './useQueueStore'

// The undo button disappears with its toast, which leaves the keyboard on <body>.
export const useRestoredTrackFocus = (list: Ref<HTMLElement | null>): void => {
  const { tracks, lastRestoredTrack } = storeToRefs(useQueueStore())

  watch(
    lastRestoredTrack,
    (restored) => {
      if (
        restored === undefined ||
        tracks.value[restored.index]?.url !== restored.url ||
        document.activeElement !== document.body
      ) {
        return
      }

      list.value
        ?.querySelector<HTMLElement>(
          `[data-track-index="${String(restored.index)}"] [data-testid="queue-track-remove"]`,
        )
        ?.focus()
    },
    { flush: 'post' },
  )
}
