import { ref, type Ref } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import { useToastStore } from '@/app/toastStore'
import type { MessageKey } from '@/i18n'
import { updateConfig, type ConfigUpdate } from '@/platform/api/configApi'

type InstantSaveOptions<T> = {
  readonly value: Ref<T>
  readonly labelKey: MessageKey
  readonly toUpdate: (value: T) => ConfigUpdate
}

export const createInstantSave = <T>({
  value,
  labelKey,
  toUpdate,
}: InstantSaveOptions<T>): ((next: T) => Promise<void>) => {
  const i18nStore = useI18nStore()
  const toastStore = useToastStore()
  const isSaving = ref(false)

  // One request at a time: parallel ones could reach the server in the wrong order.
  const saveLatest = async (confirmed: T): Promise<void> => {
    const sent = value.value
    const result = await updateConfig(toUpdate(sent))
    const nowConfirmed = result.ok ? sent : confirmed

    if (value.value !== sent) {
      await saveLatest(nowConfirmed)
      return
    }
    if (!result.ok) {
      value.value = nowConfirmed
      toastStore.show({
        message: i18nStore.t('settings.error.notSaved').replace('{setting}', i18nStore.t(labelKey)),
        variant: 'error',
      })
    }
  }

  return async (next) => {
    const confirmed = value.value
    value.value = next
    if (isSaving.value) {
      return
    }
    isSaving.value = true
    await saveLatest(confirmed)
    isSaving.value = false
  }
}
