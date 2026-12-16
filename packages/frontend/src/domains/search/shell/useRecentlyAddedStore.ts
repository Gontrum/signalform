import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getLibraryAlbums, type LibraryAlbum } from '@/platform/api/libraryApi'

const ALBUM_COUNT = 20

export const useRecentlyAddedStore = defineStore('recentlyAdded', () => {
  const albums = ref<readonly LibraryAlbum[]>([])
  const hasAnswered = ref(false)
  const lastRequestId = ref(0)
  const lastShownId = ref(0)

  const refresh = async (): Promise<void> => {
    const requestId = lastRequestId.value + 1
    lastRequestId.value = requestId

    const result = await getLibraryAlbums(ALBUM_COUNT, 0, { sort: 'recently-added' })

    if (requestId < lastShownId.value) {
      return
    }

    hasAnswered.value = true
    if (result.ok) {
      lastShownId.value = requestId
      albums.value = result.value.albums
    }
  }

  return { albums, hasAnswered, refresh }
})
