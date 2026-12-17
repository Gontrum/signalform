import { useI18nStore } from '@/app/i18nStore'
import { useToastStore } from '@/app/toastStore'
import type { QueuePlacement } from '@/domains/queue/core/types'

export const useAddToQueueToast = (): ((wasAdded: boolean, placement?: QueuePlacement) => void) => {
  const i18nStore = useI18nStore()
  const toastStore = useToastStore()

  return (wasAdded, placement = 'end') => {
    const addedKey = placement === 'next' ? 'queue.addedNext' : 'queue.added'
    toastStore.show(
      wasAdded
        ? { message: i18nStore.t(addedKey), variant: 'info' }
        : { message: i18nStore.t('queue.addFailed'), variant: 'error' },
    )
  }
}
