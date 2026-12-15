import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import { useResponsiveLayout } from '@/app/useResponsiveLayout'
import { usePlaybackStore } from './usePlaybackStore'

type UsePhonePlaybackShortcutResult = {
  readonly playbackStore: ReturnType<typeof usePlaybackStore>
  readonly hasQueuedTracks: ComputedRef<boolean>
  readonly shouldShowPhonePlaybackShortcut: ComputedRef<boolean>
}

export const usePhonePlaybackShortcut = (): UsePhonePlaybackShortcutResult => {
  const { isPhone } = useResponsiveLayout()
  const playbackStore = usePlaybackStore()

  const hasQueuedTracks = computed(() => playbackStore.queuePreview.length > 0)
  const shouldShowPhonePlaybackShortcut = computed(
    () => isPhone.value && (playbackStore.hasCurrentTrack || hasQueuedTracks.value),
  )

  return {
    playbackStore,
    hasQueuedTracks,
    shouldShowPhonePlaybackShortcut,
  }
}
