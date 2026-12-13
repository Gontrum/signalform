import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import { usePlaybackStore } from './usePlaybackStore'
import { getConfig } from '@/platform/api/configApi'
import { loveTrack, unloveTrack } from '@/platform/api/lastFmLoveApi'

type UseLoveTrackResult = {
  readonly canLove: Ref<boolean>
  readonly isLoved: Ref<boolean>
  readonly isLoving: Ref<boolean>
  readonly toggleLove: () => Promise<void>
}

export const useLoveTrack = (): UseLoveTrackResult => {
  const playbackStore = usePlaybackStore()
  const canLove = ref(false)
  const isLoved = ref(false)
  const isLoving = ref(false)

  void getConfig().then((result) => {
    canLove.value = result.ok && result.value.hasListenBrainzToken
  })

  watch(
    () => playbackStore.currentTrack?.id,
    () => {
      isLoved.value = false
    },
  )

  const toggleLove = async (): Promise<void> => {
    const currentTrack = playbackStore.currentTrack
    if (currentTrack === null || currentTrack === undefined || isLoving.value) {
      return
    }

    isLoving.value = true
    const prevLoved = isLoved.value
    isLoved.value = !prevLoved

    const success = isLoved.value
      ? await loveTrack(currentTrack.artist, currentTrack.title)
      : await unloveTrack(currentTrack.artist, currentTrack.title)

    if (!success) {
      isLoved.value = prevLoved
    }

    isLoving.value = false
  }

  return {
    canLove,
    isLoved,
    isLoving,
    toggleLove,
  }
}
