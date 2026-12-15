import { ref, watch } from 'vue'
import { getTrackPlaybackState } from '@/domains/playback/core/service'
import type { TrackPlaybackState } from '@/domains/playback/core/types'
import { usePlaybackStore } from './usePlaybackStore'

type TrackRowTap = {
  readonly key: string
  readonly url: string
  readonly play: () => void
}

type UseTrackRowPlaybackResult = {
  readonly rowState: (url: string) => TrackPlaybackState | undefined
  readonly isRowPending: (key: string) => boolean
  readonly tapRow: (tap: TrackRowTap) => void
}

export const useTrackRowPlayback = (): UseTrackRowPlaybackResult => {
  const playbackStore = usePlaybackStore()
  const pendingKey = ref<string>()

  // By url, not by id: the LMS status reports LMS's own track id.
  const rowState = (url: string): TrackPlaybackState | undefined =>
    getTrackPlaybackState(url, {
      currentTrackUrl: playbackStore.currentTrack?.url,
      isPlaying: playbackStore.isCurrentlyPlaying,
      isPaused: playbackStore.isPaused,
    })

  const isRowPending = (key: string): boolean => playbackStore.isLoading && pendingKey.value === key

  // Skipping or pausing elsewhere also sets isLoading and must not revive the last tapped row.
  watch(
    () => playbackStore.isLoading,
    (isLoading): void => {
      if (!isLoading) {
        pendingKey.value = undefined
      }
    },
  )

  const tapRow = ({ key, url, play }: TrackRowTap): void => {
    if (playbackStore.isLoading) {
      return
    }

    pendingKey.value = key
    const state = rowState(url)
    if (state === 'playing') {
      void playbackStore.pause()
    } else if (state === 'paused') {
      void playbackStore.resume()
    } else {
      play()
    }
  }

  return { rowState, isRowPending, tapRow }
}
