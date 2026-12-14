import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getUsers, type ApiUser } from '@/platform/api/usersApi'
import {
  getSelectedUserId,
  removeSelectedUserId,
  setSelectedUserId,
} from '@/platform/api/userHeader'
import {
  needsSelection as resolveNeedsSelection,
  resolveSelectedUser,
} from '@/domains/user/core/service'

export const useUserStore = defineStore('user', () => {
  const users = ref<readonly ApiUser[]>([])
  const activeListenerId = ref<string | undefined>(undefined)
  const selectedUserId = ref<string | undefined>(undefined)

  const selectedUser = computed<ApiUser | undefined>(() =>
    users.value.find((user) => user.id === selectedUserId.value),
  )
  const needsSelection = computed(() => resolveNeedsSelection(users.value, selectedUserId.value))

  const load = async (): Promise<void> => {
    const result = await getUsers()
    if (!result.ok) {
      return
    }

    users.value = result.value.users
    activeListenerId.value = result.value.activeListenerId

    const storedId = getSelectedUserId()
    const resolvedId = resolveSelectedUser(result.value.users, storedId)
    if (resolvedId !== undefined) {
      setSelectedUserId(resolvedId)
    } else if (storedId !== undefined) {
      removeSelectedUserId()
    }
    selectedUserId.value = resolvedId
  }

  const selectUser = (id: string): void => {
    setSelectedUserId(id)
    selectedUserId.value = id
  }

  return {
    users,
    activeListenerId,
    selectedUserId,
    selectedUser,
    needsSelection,
    load,
    selectUser,
  }
})
