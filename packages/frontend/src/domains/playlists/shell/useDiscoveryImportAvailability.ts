import { computed, ref } from 'vue'
import type { ComputedRef } from 'vue'
import { storeToRefs } from 'pinia'
import { getConfig } from '@/platform/api/configApi'
import { toGlobalListenBrainz, type ListenBrainzAvailability } from '@/domains/user/core/service'
import { useListenBrainzAvailability } from '@/domains/user/shell/useListenBrainzAvailability'
import { useUserStore } from '@/domains/user/shell/useUserStore'
import {
  discoveryImportHintKey,
  isDiscoveryKindAvailable,
  type DiscoveryImportHintKey,
} from '../core/discovery-availability'
import type { DiscoveryKind } from '../core/import-form'

type UseDiscoveryImportAvailabilityResult = {
  readonly isKindAvailable: (kind: DiscoveryKind) => boolean
  readonly listenBrainzHintKey: ComputedRef<DiscoveryImportHintKey | undefined>
}

// Optimistic until the config is read: an unreadable config must not hide
// sources that may work, while a profile's own account still decides.
const UNKNOWN_GLOBAL_LISTENBRAINZ: ListenBrainzAvailability = { hasUsername: true, hasToken: true }

export const useDiscoveryImportAvailability = (): UseDiscoveryImportAvailabilityResult => {
  const globalListenBrainz = ref(UNKNOWN_GLOBAL_LISTENBRAINZ)
  const { listenBrainz } = useListenBrainzAvailability(globalListenBrainz)
  const { users } = storeToRefs(useUserStore())

  void getConfig().then((result) => {
    if (result.ok) {
      globalListenBrainz.value = toGlobalListenBrainz(result.value)
    }
  })

  const isKindAvailable = (kind: DiscoveryKind): boolean =>
    isDiscoveryKindAvailable(kind, listenBrainz.value)

  const listenBrainzHintKey = computed(() =>
    discoveryImportHintKey(listenBrainz.value, users.value.length),
  )

  return { isKindAvailable, listenBrainzHintKey }
}
