import { computed, watch } from 'vue'
import type { ComputedRef } from 'vue'
import { useRoute } from 'vue-router'
import type { LibraryAlbum } from '@/platform/api/libraryApi'
import { useRecentlyAddedStore } from './useRecentlyAddedStore'

type UseRecentlyAddedResult = {
  readonly isHomeShown: ComputedRef<boolean>
  readonly isRowShown: ComputedRef<boolean>
  readonly isLoading: ComputedRef<boolean>
  readonly albums: ComputedRef<readonly LibraryAlbum[]>
}

export const useRecentlyAdded = (showFullResults: ComputedRef<boolean>): UseRecentlyAddedResult => {
  const store = useRecentlyAddedStore()
  const route = useRoute()
  const homePath = route.path

  // Leaving the results for another page drops the query before the unmount, which would pass for home.
  const isHomeShown = computed<boolean>((wasShown) =>
    route.path === homePath ? !showFullResults.value : wasShown === true,
  )

  watch(
    isHomeShown,
    (isShown) => {
      if (isShown) {
        void store.refresh()
      }
    },
    { immediate: true },
  )

  const albums = computed(() => store.albums)
  const isLoading = computed(() => !store.hasAnswered)
  const isRowShown = computed(
    () => isHomeShown.value && (isLoading.value || albums.value.length > 0),
  )

  return { isHomeShown, isRowShown, isLoading, albums }
}
