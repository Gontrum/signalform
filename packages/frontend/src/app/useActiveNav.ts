import { computed, ref, watch, type ComputedRef } from 'vue'
import { useRoute } from 'vue-router'

type NavTab = 'search' | 'library' | 'queue' | 'settings'

interface ActiveNav {
  readonly isSearch: ComputedRef<boolean>
  readonly isLibrary: ComputedRef<boolean>
  readonly isQueue: ComputedRef<boolean>
  readonly isSettings: ComputedRef<boolean>
}

const tabOfPath = (path: string): NavTab | undefined => {
  if (path === '/') return 'search'
  if (path.startsWith('/library')) return 'library'
  if (path.startsWith('/queue')) return 'queue'
  if (path.startsWith('/settings')) return 'settings'
  return undefined
}

// Module-level because App.vue unmounts the nav bars on immersive routes and swaps them by viewport.
const originTab = ref<NavTab>('search')

export const useActiveNav = (): ActiveNav => {
  const route = useRoute()

  watch(
    () => route.path,
    (path) => {
      originTab.value = tabOfPath(path) ?? originTab.value
    },
    { immediate: true },
  )

  return {
    isSearch: computed(() => originTab.value === 'search'),
    isLibrary: computed(() => originTab.value === 'library'),
    isQueue: computed(() => originTab.value === 'queue'),
    isSettings: computed(() => originTab.value === 'settings'),
  }
}
