import { useI18nStore } from '@/app/i18nStore'
import { useToastStore } from '@/app/toastStore'

export const useAddToQueueToast = (): ((wasAdded: boolean) => void) => {
  const i18nStore = useI18nStore()
  const toastStore = useToastStore()

  return (wasAdded) => {
    toastStore.show(
      wasAdded
        ? { message: i18nStore.t('queue.added'), variant: 'info' }
        : { message: i18nStore.t('queue.addFailed'), variant: 'error' },
    )
  }
}
