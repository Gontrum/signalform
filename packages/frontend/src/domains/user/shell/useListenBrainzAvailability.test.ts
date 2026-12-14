import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import type { ApiUser } from '@/platform/api/usersApi'
import type { ListenBrainzAvailability } from '@/domains/user/core/service'
import { useUserStore } from './useUserStore'
import { useListenBrainzAvailability } from './useListenBrainzAvailability'

const ada: ApiUser = {
  id: 'u1',
  name: 'Ada',
  listenBrainzUsername: 'ada_lb',
  hasListenBrainzToken: true,
}
const ben: ApiUser = { id: 'u2', name: 'Ben', hasListenBrainzToken: false }

const GLOBAL_ACCOUNT: ListenBrainzAvailability = { hasUsername: true, hasToken: true }
const NO_GLOBAL_ACCOUNT: ListenBrainzAvailability = { hasUsername: false, hasToken: false }

const givenProfiles = (users: readonly ApiUser[], selectedUserId: string | undefined): void => {
  const store = useUserStore()
  store.$patch({ users: users, selectedUserId: selectedUserId })
}

describe('useListenBrainzAvailability', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('uses the global account when there are no profiles', () => {
    const { listenBrainz, hasMultipleProfiles } = useListenBrainzAvailability(GLOBAL_ACCOUNT)

    expect(listenBrainz.value).toEqual({ hasUsername: true, hasToken: true })
    expect(hasMultipleProfiles.value).toBe(false)
  })

  it('denies both when the selected profile of two has no account although the global one exists', () => {
    givenProfiles([ada, ben], 'u2')

    const { listenBrainz, hasMultipleProfiles } = useListenBrainzAvailability(GLOBAL_ACCOUNT)

    expect(listenBrainz.value).toEqual({ hasUsername: false, hasToken: false })
    expect(hasMultipleProfiles.value).toBe(true)
  })

  it('grants both from the selected profile when the global account is missing', () => {
    givenProfiles([ada, ben], 'u1')

    const { listenBrainz } = useListenBrainzAvailability(NO_GLOBAL_ACCOUNT)

    expect(listenBrainz.value).toEqual({ hasUsername: true, hasToken: true })
  })

  it('follows a profile switch and a changed global account', () => {
    givenProfiles([ada], 'u1')
    const global = ref(NO_GLOBAL_ACCOUNT)
    const { listenBrainz } = useListenBrainzAvailability(global)
    expect(listenBrainz.value.hasToken).toBe(true)

    givenProfiles([ada, ben], 'u2')
    expect(listenBrainz.value.hasToken).toBe(false)

    givenProfiles([ben], 'u2')
    expect(listenBrainz.value.hasToken).toBe(false)
    global.value = GLOBAL_ACCOUNT
    expect(listenBrainz.value.hasToken).toBe(true)
  })
})
