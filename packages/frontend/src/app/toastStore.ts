import { defineStore } from 'pinia'
import { readonly, ref, shallowRef } from 'vue'

const TOAST_DURATION_MS = 5000

type ToastOptions = {
  readonly message: string
  readonly variant: 'info' | 'error'
  readonly action?: {
    readonly label: string
    readonly run: () => void
  }
}

type ActiveToast = ToastOptions & { readonly id: number }

export const useToastStore = defineStore('toast', () => {
  const current = shallowRef<ActiveToast>()
  const lastId = ref(0)
  const timer = ref<ReturnType<typeof setTimeout>>()

  const stopTimer = (): void => {
    clearTimeout(timer.value)
    timer.value = undefined
  }

  const dismiss = (): void => {
    stopTimer()
    current.value = undefined
  }

  const restartTimer = (): void => {
    stopTimer()
    timer.value = setTimeout(dismiss, TOAST_DURATION_MS)
  }

  const show = (options: ToastOptions): void => {
    lastId.value += 1
    current.value = { ...options, id: lastId.value }
    restartTimer()
  }

  const pause = (): void => {
    stopTimer()
  }

  const resume = (): void => {
    if (current.value !== undefined) {
      restartTimer()
    }
  }

  const runAction = (): void => {
    const action = current.value?.action
    // Closed first, so a toast that `run` shows is not dismissed with this one.
    dismiss()
    action?.run()
  }

  return { current: readonly(current), show, dismiss, pause, resume, runAction }
})
