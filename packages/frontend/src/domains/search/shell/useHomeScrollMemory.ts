import { onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { createPushReturnMemory } from '@/app/pushReturnMemory'

type HomePosition = {
  readonly top: number
  readonly left: number
}

type HomeScrollers = {
  readonly pane: Readonly<Ref<HTMLElement | null>>
  readonly row: () => HTMLElement | null | undefined
  readonly isHomeShown: Readonly<Ref<boolean>>
  readonly isContentComplete: Readonly<Ref<boolean>>
}

const usePushReturnMemory = createPushReturnMemory<HomePosition>()

export const useHomeScrollMemory = ({
  pane,
  row,
  isHomeShown,
  isContentComplete,
}: HomeScrollers): void => {
  const returned = usePushReturnMemory(() =>
    isHomeShown.value
      ? { top: pane.value?.scrollTop ?? 0, left: row()?.scrollLeft ?? 0 }
      : undefined,
  )

  if (returned === undefined || !isHomeShown.value) {
    return
  }

  const isUntouched = ref(true)
  const markTouched = (): void => {
    isUntouched.value = false
  }

  onMounted(() => {
    row()?.scrollTo({ left: returned.left })
    pane.value?.addEventListener('scroll', markTouched, { once: true })
    pane.value?.addEventListener('input', markTouched, { once: true })
  })

  watch(isHomeShown, markTouched)

  // The radio buttons wait for the config; before them the pane is too short to scroll that far.
  watch(
    isContentComplete,
    () => {
      if (isUntouched.value && pane.value?.scrollTop === 0) {
        pane.value.scrollTo({ top: returned.top })
      }
    },
    { flush: 'post', once: true },
  )
}
