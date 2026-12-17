/**
 * LMS Client - Public API
 *
 * Type-safe wrapper for Lyrion Music Server JSON-RPC 2.0 protocol.
 */

export { createLmsClient } from "./client.js";
export type { LmsClient } from "./client.js";
export type { TidalAlbumMatch } from "./tidal-search.js";
export type { TidalArtistSection } from "./tidal-albums.js";
export { SAVED_PLAYLISTS_PAGE_LIMIT } from "./queue.js";
export {
  addUrlsSequentially,
  insertUrlsBehindCurrent,
  removeIndexesSequentially,
} from "./queue-helpers.js";
export type {
  LmsConfig,
  LmsCommand,
  LmsRequest,
  LmsResponse,
  LmsError,
  SearchResult,
  SearchResponse,
  PlayerStatus,
  AlbumTrackRaw,
  ArtistAlbumRaw,
  LibraryAlbumRaw,
  LibraryAlbumFilters,
  LibraryArtistRaw,
  LmsGenreRaw,
  TidalAlbumRaw,
  TidalTrackRaw,
  TidalArtistAlbumRaw,
  TidalSearchArtistRaw,
  QueueTrackRaw,
  RescanProgress,
  SavedPlaylist,
} from "./types.js";
