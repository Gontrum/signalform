import { computed, onMounted, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { storeToRefs } from 'pinia'
import {
  createUser,
  deleteUser,
  renameUser,
  setUserListenBrainz,
  type ApiUser,
} from '@/platform/api/usersApi'
import {
  NO_GLOBAL_LISTENBRAINZ,
  scrobbleTargetLine,
  toListenBrainzUpdate,
  type ProfileDraft,
} from '../core/service'
import { useUserStore } from './useUserStore'

type UseUserProfilesResult = {
  readonly users: Ref<readonly ApiUser[]>
  readonly selectedUserId: Ref<string | undefined>
  readonly scrobbleTargetName: ComputedRef<string | undefined>
  readonly scrobblesNobody: ComputedRef<boolean>
  readonly newProfileName: Ref<string>
  readonly actionError: Ref<boolean>
  readonly savedUserId: Ref<string | undefined>
  readonly addProfile: () => Promise<void>
  readonly saveProfile: (user: ApiUser, draft: ProfileDraft) => Promise<void>
  readonly clearToken: (userId: string) => Promise<void>
  readonly removeProfile: (userId: string) => Promise<void>
  readonly selectProfile: (userId: string) => void
}

export const useUserProfiles = (): UseUserProfilesResult => {
  const userStore = useUserStore()
  const { users, selectedUserId, activeListenerId } = storeToRefs(userStore)

  const newProfileName = ref('')
  const actionError = ref(false)
  const savedUserId = ref<string | undefined>(undefined)

  // The line only appears from two profiles on, where the shared account never applies.
  const line = computed(() =>
    scrobbleTargetLine(users.value, activeListenerId.value, NO_GLOBAL_LISTENBRAINZ),
  )
  const scrobbleTargetName = computed(() =>
    line.value.kind === 'user' ? line.value.name : undefined,
  )
  const scrobblesNobody = computed(() => line.value.kind === 'nobody')

  onMounted(() => {
    void userStore.load()
  })

  const startAction = (): void => {
    actionError.value = false
    savedUserId.value = undefined
  }

  const addProfile = async (): Promise<void> => {
    const name = newProfileName.value.trim()
    if (name === '') {
      return
    }

    startAction()
    const result = await createUser(name)
    if (!result.ok) {
      actionError.value = true
      return
    }

    newProfileName.value = ''
    await userStore.load()
  }

  const saveProfile = async (user: ApiUser, draft: ProfileDraft): Promise<void> => {
    startAction()
    const name = draft.name.trim()
    if (name !== '' && name !== user.name) {
      const renamed = await renameUser(user.id, name)
      if (!renamed.ok) {
        actionError.value = true
        return
      }
    }

    const update = toListenBrainzUpdate(user, draft)
    if (update !== undefined) {
      const updated = await setUserListenBrainz(user.id, update)
      if (!updated.ok) {
        actionError.value = true
        await userStore.load()
        return
      }
    }

    savedUserId.value = user.id
    await userStore.load()
  }

  const clearToken = async (userId: string): Promise<void> => {
    startAction()
    const result = await setUserListenBrainz(userId, { token: '' })
    if (!result.ok) {
      actionError.value = true
      return
    }

    await userStore.load()
  }

  const removeProfile = async (userId: string): Promise<void> => {
    startAction()
    const result = await deleteUser(userId)
    if (!result.ok) {
      actionError.value = true
      return
    }

    await userStore.load()
  }

  const selectProfile = (userId: string): void => {
    userStore.selectUser(userId)
  }

  return {
    users,
    selectedUserId,
    scrobbleTargetName,
    scrobblesNobody,
    newProfileName,
    actionError,
    savedUserId,
    addProfile,
    saveProfile,
    clearToken,
    removeProfile,
    selectProfile,
  }
}
