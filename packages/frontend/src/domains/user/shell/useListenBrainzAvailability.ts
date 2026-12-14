import { computed, toValue } from 'vue'
import type { ComputedRef, MaybeRefOrGetter } from 'vue'
import { storeToRefs } from 'pinia'
import {
  listenBrainzAvailability,
  type ListenBrainzAvailability,
} from '@/domains/user/core/service'
import { useUserStore } from './useUserStore'

type UseListenBrainzAvailabilityResult = {
  readonly listenBrainz: ComputedRef<ListenBrainzAvailability>
  readonly hasMultipleProfiles: ComputedRef<boolean>
}

export const useListenBrainzAvailability = (
  global: MaybeRefOrGetter<ListenBrainzAvailability>,
): UseListenBrainzAvailabilityResult => {
  const { users, selectedUserId } = storeToRefs(useUserStore())

  const listenBrainz = computed(() =>
    listenBrainzAvailability(users.value, selectedUserId.value, toValue(global)),
  )
  const hasMultipleProfiles = computed(() => users.value.length > 1)

  return { listenBrainz, hasMultipleProfiles }
}
