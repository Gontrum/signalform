import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRedirectOption } from 'vue-router'
import SearchPanel from '../domains/search/ui/SearchPanel.vue'
import { buildLibraryRouteQuery, parseLibraryRouteQuery } from '../domains/library/core/route-query'

// Module augmentation: routes carry a `depth` used to derive push/pop page
// transitions (see App.vue's afterEach hook). Top-level tabs (home, library,
// queue, settings, setup) are depth 1; drill-down/detail screens are depth 2.
declare module 'vue-router' {
  interface RouteMeta {
    readonly depth?: number
  }
}

const legacyTagsRedirect: RouteRecordRedirectOption = (to) => ({
  path: '/library',
  query: buildLibraryRouteQuery(parseLibraryRouteQuery({ tag: to.query['q'] })),
})

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: SearchPanel,
      meta: { depth: 1 },
    },
    {
      path: '/album/tidal-search',
      name: 'tidal-search-album',
      component: (): Promise<typeof import('../domains/album/ui/AlbumDetailView.vue')> =>
        import('../domains/album/ui/AlbumDetailView.vue'),
      meta: { depth: 2 },
    },
    {
      path: '/album/:albumId',
      name: 'album-detail',
      component: (): Promise<typeof import('../domains/album/ui/AlbumDetailView.vue')> =>
        import('../domains/album/ui/AlbumDetailView.vue'),
      meta: { depth: 2 },
    },
    {
      path: '/setup',
      name: 'setup',
      component: (): Promise<typeof import('../domains/setup/ui/SetupWizardView.vue')> =>
        import('../domains/setup/ui/SetupWizardView.vue'),
      meta: { depth: 1 },
    },
    {
      path: '/artist/unified',
      name: 'unified-artist',
      component: (): Promise<typeof import('../domains/artist/ui/UnifiedArtistView.vue')> =>
        import('../domains/artist/ui/UnifiedArtistView.vue'),
      meta: { depth: 2 },
    },
    {
      path: '/queue',
      name: 'queue',
      component: (): Promise<typeof import('../domains/queue/ui/QueueView.vue')> =>
        import('../domains/queue/ui/QueueView.vue'),
      meta: { depth: 1 },
    },
    {
      path: '/playlists',
      name: 'playlists',
      component: (): Promise<typeof import('../domains/playlists/ui/PlaylistsView.vue')> =>
        import('../domains/playlists/ui/PlaylistsView.vue'),
      meta: { depth: 2 },
    },
    {
      path: '/library',
      name: 'library',
      component: (): Promise<typeof import('../domains/library/ui/LibraryView.vue')> =>
        import('../domains/library/ui/LibraryView.vue'),
      meta: { depth: 1 },
    },
    {
      path: '/settings',
      name: 'settings',
      component: (): Promise<typeof import('../domains/settings/ui/SettingsView.vue')> =>
        import('../domains/settings/ui/SettingsView.vue'),
      meta: { depth: 1 },
    },
    {
      path: '/tags',
      redirect: legacyTagsRedirect,
    },
    {
      path: '/now-playing',
      name: 'now-playing',
      component: (): Promise<typeof import('../domains/playback/ui/NowPlayingView.vue')> =>
        import('../domains/playback/ui/NowPlayingView.vue'),
      meta: { depth: 2 },
    },
  ],
})

// A beforeEnter on the home route would miss a navigation that only changes its query.
router.beforeEach((to) => {
  if (to.name !== 'home') {
    return true
  }

  const query = buildLibraryRouteQuery(parseLibraryRouteQuery(to.query))
  if (query.tag === undefined) {
    return true
  }

  // Back and forward have already made the old address the current entry; on a push,
  // replace would drop the screen the user came from instead.
  const isCurrentEntry = router.resolve(router.options.history.location).fullPath === to.fullPath
  return { path: '/library', query, ...(isCurrentEntry ? { replace: true } : {}) }
})

export default router
