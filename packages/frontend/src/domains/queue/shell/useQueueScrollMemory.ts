import { nextTick, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { createPushReturnMemory } from '@/app/pushReturnMemory'

const usePushReturnMemory = createPushReturnMemory<number>()

type QueueScrollMemory = {
  readonly hasSavedPosition: boolean
}

export const useQueueScrollMemory = (
  container: Ref<HTMLElement | null>,
  isListRendered: () => boolean,
): QueueScrollMemory => {
  const positionToRestore = usePushReturnMemory(() => container.value?.scrollTop ?? 0)
  const hasRestored = ref(false)

  watch(
    isListRendered,
    async (isRendered) => {
      if (!isRendered || hasRestored.value || positionToRestore === undefined) {
        return
      }

      hasRestored.value = true
      await nextTick()
      container.value?.scrollTo({ top: positionToRestore })
    },
    { immediate: true },
  )

  return { hasSavedPosition: positionToRestore !== undefined }
}
