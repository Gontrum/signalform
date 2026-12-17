import type { Page } from '@playwright/test'
import { setupApiMocks, type ApiMocks } from './mockApi.ts'
import {
  SELECTED_USER_STORAGE_KEY,
  albumDetailResponse,
  artistByNameResponse,
  artistEnrichmentResponse,
  artistImagesResponse,
  artistTidalReleasesResponse,
  artistTopAlbumsResponse,
  artistTopTracksResponse,
  listenBrainzConfig,
  listenBrainzUsersResponse,
  pagedLibraryAlbumsResponse,
  playingStatusResponse,
  populatedSearchResponse,
  radioQueueResponse,
  recentlyAddedAlbumsResponse,
  savedPlaylistsResponse,
  similarArtistsResponse,
  tagAlbumsResponse,
  tidalPlaylistsResponse,
} from './fixtures.ts'

export interface AppScreen {
  readonly name: string
  readonly path: string
  readonly mocks?: ApiMocks
  readonly selectedUserId?: string
  readonly open?: (page: Page) => Promise<void>
  readonly expectedTestIds: readonly string[]
}

export const BOTTOM_CHROME_TEST_IDS = [
  'mini-player',
  'mini-player-playpause',
  'mini-player-next',
  'bottom-nav-search',
  'bottom-nav-library',
  'bottom-nav-queue',
  'bottom-nav-settings',
] as const

export const appScreens: readonly AppScreen[] = [
  {
    name: '/',
    path: '/',
    mocks: { libraryAlbums: recentlyAddedAlbumsResponse },
    expectedTestIds: [
      'search-input',
      'recently-added-album',
      'personal-radio-button',
      'loved-radio-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: 'search results',
    path: '/?q=nova&full=true',
    mocks: {
      search: populatedSearchResponse,
      genreTags: { tags: [{ name: 'nova', count: 0, url: 'https://example.com' }] },
    },
    expectedTestIds: [
      'back-button',
      'genre-radio-from-search-button',
      'track-row-play',
      'track-row-menu',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/library grid',
    path: '/library',
    mocks: { libraryAlbums: pagedLibraryAlbumsResponse },
    expectedTestIds: [
      'library-playlists-link',
      'rescan-library-button',
      'source-local',
      'browse-mode-artists',
      'list-view-button',
      'library-search-input',
      'filter-summary',
      'album-card-menu',
      'load-more-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/library list',
    path: '/library',
    mocks: { libraryAlbums: pagedLibraryAlbumsResponse },
    open: async (page) => {
      await page.getByTestId('list-view-button').click()
    },
    expectedTestIds: [
      'grid-view-button',
      'list-row-play-button',
      'list-row-menu',
      'load-more-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/library format tag',
    path: '/library?tag=sacd',
    mocks: { tagAlbums: tagAlbumsResponse },
    expectedTestIds: [
      'source-local',
      'browse-mode-artists',
      'library-search-input',
      'filter-summary',
      'filter-summary-clear',
      'tag-album-card',
      'tag-albums-load-more',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/album/42',
    path: '/album/42',
    mocks: { albumDetail: albumDetailResponse },
    expectedTestIds: [
      'page-header-back',
      'artist-link-button',
      'track-row-play',
      'track-row-menu',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/artist/unified',
    path: '/artist/unified?name=Mara+Voss',
    mocks: {
      artistByName: artistByNameResponse,
      artistTidalReleases: artistTidalReleasesResponse,
      artistTopTracks: artistTopTracksResponse,
      artistTopAlbums: artistTopAlbumsResponse,
      artistEnrichment: artistEnrichmentResponse,
      similarArtists: similarArtistsResponse,
      artistImages: artistImagesResponse,
    },
    expectedTestIds: [
      'page-header-back',
      'artist-radio-button',
      'genre-tag-radio-button',
      'top-tracks-add-all-button',
      'track-row-play',
      'track-row-menu',
      'artist-sort-year',
      'local-album-item',
      'tidal-album-item',
      'tidal-single-item',
      'tidal-compilation-item',
      'similar-artist-card',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/queue',
    path: '/queue',
    expectedTestIds: [
      'radio-mode-toggle',
      'queue-menu',
      'queue-track-jump',
      'queue-track-reorder',
      'queue-track-remove',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/playlists',
    path: '/playlists',
    mocks: { playlists: savedPlaylistsResponse, tidalPlaylists: tidalPlaylistsResponse },
    expectedTestIds: [
      'page-header-back',
      'playlist-name-input',
      'playlist-save-button',
      'playlist-tracks-toggle',
      'playlist-rename-button',
      'playlist-load-button',
      'playlist-delete-button',
      'tidal-playlist-tracks-toggle',
      'tidal-playlist-play',
      'playlist-import-toggle',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/settings',
    path: '/settings',
    mocks: { users: listenBrainzUsersResponse },
    selectedUserId: 'user-ada',
    expectedTestIds: [
      'lms-host-input',
      'lms-port-input',
      'discover-button',
      'lms-mac-input',
      'player-id-input',
      'list-players-button',
      'language-select',
      'fanart-key-input',
      'discogs-token-input',
      'listenbrainz-username-input',
      'listenbrainz-token-input',
      'personal-radio-toggle',
      'scrobbling-toggle',
      'save-button',
      'run-setup-button',
      'user-name-input',
      'user-lb-username-input',
      'user-lb-token-input',
      'user-save-button',
      'this-is-me-button',
      'user-lb-token-clear',
      'user-delete-button',
      'new-user-input',
      'add-user-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
  },
  {
    name: '/now-playing',
    path: '/now-playing',
    expectedTestIds: [
      'page-header-back',
      'track-artist',
      'track-album',
      'love-button',
      'sleep-timer-button',
      'shuffle-button',
      'previous-button',
      'play-pause-button',
      'next-button',
      'repeat-button',
      'view-full-queue',
    ],
  },
]

export const mockAppScreen = async (page: Page, screen: AppScreen): Promise<void> => {
  if (screen.selectedUserId !== undefined) {
    await page.addInitScript(
      ([key, id]) => {
        window.localStorage.setItem(key, id)
      },
      [SELECTED_USER_STORAGE_KEY, screen.selectedUserId] as const,
    )
  }
  await setupApiMocks(page, {
    config: listenBrainzConfig,
    playbackStatus: playingStatusResponse,
    queue: radioQueueResponse,
    ...screen.mocks,
  })
}
