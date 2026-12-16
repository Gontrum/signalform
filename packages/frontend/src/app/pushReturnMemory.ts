import { onBeforeUnmount, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { RouteLocationNormalized, Router } from 'vue-router'

type SavedPosition<Position> = {
  readonly position: Position
  readonly path: string
}

const isTabRoot = (route: RouteLocationNormalized): boolean => (route.meta.depth ?? 1) <= 1

// Call at module scope: App.vue destroys the screen on a push, and the position has to outlive it.
export const createPushReturnMemory = <Position>(): ((
  readPosition: () => Position | undefined,
) => Position | undefined) => {
  const saved = shallowRef<SavedPosition<Position>>()
  const guardedRouters = new WeakSet<Router>()

  // From a pushed screen the user can reach another tab while no component is left to drop the position.
  const forgetWhenAnotherTabIsReached = (router: Router): void => {
    if (guardedRouters.has(router)) {
      return
    }
    guardedRouters.add(router)

    router.afterEach((to) => {
      if (saved.value !== undefined && isTabRoot(to) && to.path !== saved.value.path) {
        saved.value = undefined
      }
    })
  }

  return (readPosition) => {
    const router = useRouter()
    const path = useRoute().path

    forgetWhenAnotherTabIsReached(router)

    // Read and clear: a stale position would override every later arrival.
    const returned = saved.value?.position
    saved.value = undefined

    onBeforeUnmount(() => {
      // The route is already the destination here.
      const isLeavingForAPush = !isTabRoot(router.currentRoute.value)
      const position = isLeavingForAPush ? readPosition() : undefined
      saved.value = position === undefined ? undefined : { position, path }
    })

    return returned
  }
}
