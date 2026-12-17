/**
 * Playwright network mock helpers for E2E tests.
 *
 * Strategy: intercept api paths only (not page resources), then dispatch
 * by URL inside a single handler to avoid route ordering issues.
 */
import type { Page, Route, Request } from '@playwright/test'
import {
  emptyAutocompleteResponse,
  libraryAlbumsResponse,
  libraryGenresResponse,
  singleTrackQueueResponse,
  defaultConfigResponse,
} from './fixtures.ts'

type JsonValue = string | number | boolean | null | JsonObject | JsonArray
// `| undefined` on the index signature only: fixtures may omit optional fields
// (e.g. a genre without `albumCount`), and JSON.stringify drops them the same
// way the backend omits them.
type JsonObject = { readonly [key: string]: JsonValue | undefined }
type JsonArray = readonly JsonValue[]

const fulfill200 = async (route: Route, body: JsonValue): Promise<void> => {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

/**
 * Mirror the backend's config semantics: a `null` in an update clears the
 * field, and masked config responses omit unset fields entirely
 * (see backend config core `mergeConfigUpdate`/`maskConfig`).
 */
const omitNullValues = (obj: JsonObject): JsonObject =>
  Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== null))

export interface ApiMocks {
  readonly search?: JsonObject
  readonly autocomplete?: JsonObject
  readonly albumDetail?: JsonObject
  readonly albumEnrichment?: JsonObject
  readonly libraryAlbums?: JsonObject
  readonly libraryGenres?: JsonObject
  readonly queue?: JsonValue
  readonly playbackStatus?: JsonObject
  readonly config?: JsonObject
  readonly users?: JsonObject
  readonly setupDiscover?: JsonObject
  readonly setupPlayers?: JsonObject
  readonly playlists?: JsonObject
  readonly playlistTracks?: JsonObject
  readonly tidalPlaylists?: JsonObject
  readonly tidalPlaylistTracks?: JsonObject
  readonly artistByName?: JsonObject
  readonly artistTidalReleases?: JsonObject
  readonly artistTopTracks?: JsonObject
  readonly artistTopAlbums?: JsonObject
  readonly artistEnrichment?: JsonObject
  readonly similarArtists?: JsonArray
  readonly artistImages?: JsonObject
  readonly tagAlbums?: JsonObject
  readonly genreTags?: JsonObject
}

const emptyTidalReleasesResponse: JsonObject = { singles: [], compilations: [] }
const emptyPlaylistsResponse: JsonObject = { playlists: [] }
const emptyGenreTagsResponse: JsonObject = { tags: [] }
const emptyPlaylistTracksResponse: JsonObject = { tracks: [], hasMore: false }
const emptyTidalPlaylistTracksResponse: JsonObject = { tracks: [], totalCount: 0, hasMore: false }

/**
 * Register route handlers for all API requests and suppress socket.io.
 * Page resources (HTML, JS, CSS) are NOT intercepted — only API calls.
 * Dispatch is done by URL inside the handler to avoid LIFO ordering issues.
 *
 * Also aborts socket.io connection attempts — no backend runs in E2E tests,
 * so we abort cleanly rather than waiting for connection timeouts.
 */
export const setupApiMocks = async (page: Page, mocks: ApiMocks = {}): Promise<void> => {
  // Config state — mutable so PUT updates survive page.reload() within the same test.
  // Declared in the closure so each test gets its own independent copy.
  let currentConfig: JsonObject = { ...defaultConfigResponse, ...mocks.config }

  // Abort socket.io requests — suppresses WS connection errors in E2E (no backend)
  await page.route(
    (url: URL) => url.pathname.startsWith('/socket.io'),
    (route: Route) => {
      void route.abort()
    },
  )

  // Use a URL predicate: only intercept paths that START with /api/
  // (avoids intercepting Vite source module URLs like /src/api/albumApi.ts)
  await page.route(
    (url: URL) => url.pathname.startsWith('/api/'),
    async (route: Route) => {
      const requestUrl = new URL(route.request().url())
      const pathname = requestUrl.pathname
      const method = route.request().method()

      // Autocomplete — returns mocks.autocomplete when supplied, otherwise empty
      // (empty suppresses background calls for tests that don't care about it).
      if (pathname === '/api/search/autocomplete') {
        await fulfill200(route, mocks.autocomplete ?? emptyAutocompleteResponse)
        return
      }

      // Full search (POST /api/search)
      if (pathname === '/api/search' && method === 'POST' && mocks.search) {
        await fulfill200(route, mocks.search)
        return
      }

      // Album detail (GET /api/album/:id — note: singular "album")
      if (pathname.startsWith('/api/album/') && method === 'GET' && mocks.albumDetail) {
        await fulfill200(route, mocks.albumDetail)
        return
      }

      // Library albums (GET /api/library/albums)
      if (pathname === '/api/library/albums' && method === 'GET') {
        await fulfill200(route, mocks.libraryAlbums ?? libraryAlbumsResponse)
        return
      }

      // Library genres (GET /api/library/genres) — without this the genre chips
      // and their datalist never render, so no a11y scan ever reaches them.
      if (pathname === '/api/library/genres' && method === 'GET') {
        await fulfill200(route, mocks.libraryGenres ?? libraryGenresResponse)
        return
      }

      // Queue (GET /api/queue) — only the bare /queue endpoint, not /queue/...
      if (pathname === '/api/queue' && method === 'GET') {
        await fulfill200(route, mocks.queue ?? singleTrackQueueResponse)
        return
      }

      // Playback status (GET /api/playback/status)
      if (pathname === '/api/playback/status' && method === 'GET' && mocks.playbackStatus) {
        await fulfill200(route, mocks.playbackStatus)
        return
      }

      if (pathname === '/api/users' && method === 'GET' && mocks.users) {
        await fulfill200(route, mocks.users)
        return
      }

      // Opt-in: unmocked, both fall through to the empty-body
      // default below and fail their Zod parse in setupApi — the state every
      // spec that only renders the wizard was written against.
      if (pathname === '/api/setup/discover' && method === 'GET' && mocks.setupDiscover) {
        await fulfill200(route, mocks.setupDiscover)
        return
      }

      if (pathname === '/api/setup/players' && method === 'GET' && mocks.setupPlayers) {
        await fulfill200(route, mocks.setupPlayers)
        return
      }

      // Saved playlists (GET /api/playlists) — the panel only renders rows for a
      // schema-valid body, so the empty default keeps unrelated specs at the
      // "no playlists yet" state instead of the generic empty-body fallback.
      if (pathname === '/api/playlists' && method === 'GET') {
        await fulfill200(route, mocks.playlists ?? emptyPlaylistsResponse)
        return
      }

      // One saved playlist's tracks (GET /api/playlists/:id/tracks)
      if (/^\/api\/playlists\/[^/]+\/tracks$/.test(pathname) && method === 'GET') {
        await fulfill200(route, mocks.playlistTracks ?? emptyPlaylistTracksResponse)
        return
      }

      // Tidal playlists (GET /api/tidal/playlists)
      if (pathname === '/api/tidal/playlists' && method === 'GET') {
        await fulfill200(route, mocks.tidalPlaylists ?? emptyPlaylistsResponse)
        return
      }

      // One Tidal playlist's tracks (GET /api/tidal/playlists/:id/tracks)
      if (/^\/api\/tidal\/playlists\/[^/]+\/tracks$/.test(pathname) && method === 'GET') {
        await fulfill200(route, mocks.tidalPlaylistTracks ?? emptyTidalPlaylistTracksResponse)
        return
      }

      if (pathname === '/api/artist/by-name' && method === 'GET' && mocks.artistByName) {
        await fulfill200(route, mocks.artistByName)
        return
      }

      if (pathname === '/api/artist/tidal-releases' && method === 'GET') {
        await fulfill200(route, mocks.artistTidalReleases ?? emptyTidalReleasesResponse)
        return
      }

      if (pathname === '/api/artist/top-tracks' && method === 'GET' && mocks.artistTopTracks) {
        await fulfill200(route, mocks.artistTopTracks)
        return
      }

      if (pathname === '/api/artist/top-albums' && method === 'GET' && mocks.artistTopAlbums) {
        await fulfill200(route, mocks.artistTopAlbums)
        return
      }

      if (pathname === '/api/enrichment/album' && method === 'GET' && mocks.albumEnrichment) {
        await fulfill200(route, mocks.albumEnrichment)
        return
      }

      if (pathname === '/api/enrichment/artist' && method === 'GET' && mocks.artistEnrichment) {
        await fulfill200(route, mocks.artistEnrichment)
        return
      }

      if (
        pathname === '/api/enrichment/artist/similar' &&
        method === 'GET' &&
        mocks.similarArtists
      ) {
        await fulfill200(route, mocks.similarArtists)
        return
      }

      if (pathname === '/api/enrichment/artist/images' && method === 'GET' && mocks.artistImages) {
        await fulfill200(route, mocks.artistImages)
        return
      }

      if (pathname === '/api/tags/discogs/albums' && method === 'GET' && mocks.tagAlbums) {
        await fulfill200(route, mocks.tagAlbums)
        return
      }

      if (pathname === '/api/tags/search' && method === 'GET') {
        await fulfill200(route, mocks.genreTags ?? emptyGenreTagsResponse)
        return
      }

      // Playback volume (GET /api/playback/volume)
      if (pathname === '/api/playback/volume' && method === 'GET') {
        await fulfill200(route, { level: 70 })
        return
      }

      // Config (GET /api/config) — settings view requires a Zod-valid response.
      // Returns currentConfig so language changes from PUT survive page.reload().
      if (pathname === '/api/config' && method === 'GET') {
        await fulfill200(route, currentConfig)
        return
      }

      // Config update (PUT /api/config) — merge into currentConfig so subsequent
      // GETs (including after page.reload()) return the updated language/settings.
      if (pathname === '/api/config' && method === 'PUT') {
        const body = route.request().postDataJSON() as JsonObject
        currentConfig = omitNullValues({ ...currentConfig, ...body })
        await fulfill200(route, currentConfig)
        return
      }

      // Default: return 200 OK with empty body for all other /api/** requests
      // (POST playback endpoints, POST queue/add, POST queue/jump, etc.)
      await fulfill200(route, {})
    },
  )
}

/**
 * Capture a request to a specific URL pattern and return it.
 *
 * @param page - Playwright Page instance
 * @param urlPattern - Substring to match against the request URL
 * @param method - HTTP method to match (default: 'POST')
 */
export const captureRequest = (
  page: Page,
  urlPattern: string,
  method = 'POST',
): Promise<Request> => {
  return page.waitForRequest(
    (req: Request) => req.url().includes(urlPattern) && req.method() === method,
  )
}
