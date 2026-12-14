import { computed, onScopeDispose, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { usePlaybackStore } from './usePlaybackStore'
import { getConfig, onConfigUpdated } from '@/platform/api/configApi'
import { loveTrack, unloveTrack } from '@/platform/api/loveApi'
import { NO_GLOBAL_LISTENBRAINZ, toGlobalListenBrainz } from '@/domains/user/core/service'
import { useListenBrainzAvailability } from '@/domains/user/shell/useListenBrainzAvailability'

type UseLoveTrackResult = {
  readonly canLove: ComputedRef<boolean>
  readonly isLoved: Ref<boolean>
  readonly isLoving: Ref<boolean>
  readonly toggleLove: () => Promise<void>
}

export const useLoveTrack = (): UseLoveTrackResult => {
  const playbackStore = usePlaybackStore()
  const globalListenBrainz = ref(NO_GLOBAL_LISTENBRAINZ)
  const { listenBrainz } = useListenBrainzAvailability(globalListenBrainz)
  const canLove = computed(() => listenBrainz.value.hasToken)
  const isLoved = ref(false)
  const isLoving = ref(false)

  const hasSavedConfig = { current: false }
  const unsubscribe = onConfigUpdated((config) => {
    hasSavedConfig.current = true
    globalListenBrainz.value = toGlobalListenBrainz(config)
  })
  onScopeDispose(unsubscribe, true)

  void getConfig().then((result) => {
    // A save that landed first is newer than this initial read.
    if (!hasSavedConfig.current) {
      globalListenBrainz.value = result.ok
        ? toGlobalListenBrainz(result.value)
        : NO_GLOBAL_LISTENBRAINZ
    }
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
