import type { Result } from "@signalform/shared";
import type { Language } from "../../infrastructure/config/index.js";
import type { DiscogsClient } from "../discogs-client/index.js";
import type { DeezerClient } from "../deezer-client/index.js";
import type { HttpSourceError } from "../http-source.js";
import type { ListenBrainzClient } from "../listenbrainz-client/index.js";
import type { MusicBrainzClient } from "../musicbrainz-client/index.js";
import type { WikimediaClient } from "../wikimedia-client/index.js";

// Source "not found" is mapped to a coded NotFoundError (code 6), so the
// uncoded HttpSourceError variant never reaches callers.
export type DiscoveryError =
  | Exclude<HttpSourceError, { readonly type: "NotFoundError" }>
  | {
      readonly type: "NotFoundError";
      readonly code: number;
      readonly message: string;
    }
  | { readonly type: "CircuitOpenError"; readonly message: string }
  | { readonly type: "NotConfigured"; readonly message: string };

export type DiscoveryPeriod =
  "overall" | "7day" | "1month" | "3month" | "6month" | "12month";

// Recommendation metadata only; resolving to a playable LMS track happens in the features.
export type SimilarTrack = {
  readonly name: string;
  readonly artist: string;
  readonly mbid?: string;
  /** Similarity score 0-1. */
  readonly match: number;
  /** Seconds; absent when unknown. */
  readonly duration?: number;
  /** Source page URL, not a playback URL. */
  readonly url: string;
};

export type SimilarArtist = {
  readonly name: string;
  readonly mbid?: string;
  /** Similarity score 0-1. */
  readonly match: number;
  readonly url: string;
};

export type ArtistInfo = {
  readonly name: string;
  readonly mbid?: string;
  readonly listeners: number;
  readonly playcount: number;
  readonly tags: readonly string[];
  /** Plain-text summary; empty when no article exists. */
  readonly bio: string;
};

export type AlbumInfo = {
  readonly name: string;
  readonly mbid?: string;
  readonly listeners: number;
  readonly playcount: number;
  readonly tags: readonly string[];
  /** Plain-text summary; empty when no article exists. */
  readonly wiki: string;
};

export type ArtistTopTrack = {
  readonly name: string;
  readonly artist: string;
  readonly mbid?: string;
  readonly playcount: number;
  readonly listeners: number;
  readonly url: string;
};

export type ArtistTopAlbum = {
  readonly name: string;
  readonly artist: string;
  readonly mbid?: string;
  readonly playcount: number;
  readonly url: string;
};

export type TagTopTrack = {
  readonly name: string;
  readonly artist: string;
  readonly mbid?: string;
  readonly url: string;
};

export type TagSearchResult = {
  readonly name: string;
  readonly count: number;
  readonly url: string;
};

export type UserTopArtist = {
  readonly name: string;
  readonly mbid?: string;
  readonly playcount: number;
  readonly url: string;
};

export type UserTopTrack = {
  readonly name: string;
  readonly artist: string;
  readonly mbid?: string;
  readonly playcount: number;
  readonly url: string;
};

export type UserLovedTrack = {
  readonly name: string;
  readonly artist: string;
  readonly mbid?: string;
  readonly url: string;
};

export type UserRecentTrack = {
  readonly name: string;
  readonly artist: string;
  readonly url: string;
};

export type RecommendedTrack = {
  readonly name: string;
  readonly artist: string;
  readonly url: string;
};

export type DiscoverySource =
  "deezer" | "discogs" | "musicbrainz" | "listenbrainz" | "wikimedia";

export type DiscoveryMethod =
  | "getSimilarTracks"
  | "getSimilarArtists"
  | "getArtistTopTracks"
  | "getArtistTopAlbums"
  | "getArtistInfo"
  | "getAlbumInfo"
  | "getTagTopTracks"
  | "searchTags"
  | "getUserTopArtists"
  | "getUserTopTracks"
  | "getUserLovedTracks"
  | "getUserRecentTracks"
  | "getRecommendedTracks";

export type ListenBrainzWriteMethod =
  "scrobble" | "nowPlaying" | "love" | "unlove";

export type DiscoveryClient = {
  readonly getSimilarTracks: (
    artist: string,
    track: string,
    limit?: number,
  ) => Promise<Result<readonly SimilarTrack[], DiscoveryError>>;
  readonly getSimilarArtists: (
    artist: string,
    limit?: number,
  ) => Promise<Result<readonly SimilarArtist[], DiscoveryError>>;
  readonly getArtistInfo: (
    artist: string,
    language?: Language,
  ) => Promise<Result<ArtistInfo, DiscoveryError>>;
  readonly getAlbumInfo: (
    artist: string,
    album: string,
    language?: Language,
  ) => Promise<Result<AlbumInfo, DiscoveryError>>;
  readonly getArtistTopTracks: (
    artist: string,
    limit?: number,
  ) => Promise<Result<readonly ArtistTopTrack[], DiscoveryError>>;
  readonly getArtistTopAlbums: (
    artist: string,
    limit?: number,
  ) => Promise<Result<readonly ArtistTopAlbum[], DiscoveryError>>;
  readonly getTagTopTracks: (
    tag: string,
    page?: number,
    limit?: number,
  ) => Promise<Result<readonly TagTopTrack[], DiscoveryError>>;
  readonly searchTags: (
    query: string,
    limit?: number,
  ) => Promise<Result<readonly TagSearchResult[], DiscoveryError>>;
  readonly getUserTopArtists: (
    username: string,
    period?: DiscoveryPeriod,
    limit?: number,
  ) => Promise<Result<readonly UserTopArtist[], DiscoveryError>>;
  readonly getUserTopTracks: (
    username: string,
    period?: DiscoveryPeriod,
    limit?: number,
  ) => Promise<Result<readonly UserTopTrack[], DiscoveryError>>;
  readonly getUserLovedTracks: (
    username: string,
    limit?: number,
  ) => Promise<Result<readonly UserLovedTrack[], DiscoveryError>>;
  readonly getUserRecentTracks: (
    username: string,
    limit?: number,
  ) => Promise<Result<readonly UserRecentTrack[], DiscoveryError>>;
  readonly getRecommendedTracks: (
    username: string,
    limit?: number,
  ) => Promise<Result<readonly RecommendedTrack[], DiscoveryError>>;
  readonly nowPlaying: (
    token: string,
    params: {
      readonly artist: string;
      readonly track: string;
      readonly duration?: number;
    },
  ) => Promise<Result<void, DiscoveryError>>;
  readonly scrobble: (
    token: string,
    params: {
      readonly artist: string;
      readonly track: string;
      readonly timestamp: number;
      readonly duration?: number;
    },
  ) => Promise<Result<void, DiscoveryError>>;
  readonly love: (
    token: string,
    params: {
      readonly artist: string;
      readonly track: string;
    },
  ) => Promise<Result<void, DiscoveryError>>;
  readonly unlove: (
    token: string,
    params: {
      readonly artist: string;
      readonly track: string;
    },
  ) => Promise<Result<void, DiscoveryError>>;
};

export type ListenBrainzCredentials = {
  readonly username?: string;
  readonly token?: string;
};

export type DiscoveryBreakerConfig = {
  readonly failureThreshold: number;
  readonly resetTimeoutMs: number;
};

export type DiscoveryClientDeps = {
  readonly deezer: DeezerClient;
  readonly musicBrainz: MusicBrainzClient;
  readonly listenBrainz: ListenBrainzClient;
  readonly wikimedia: WikimediaClient;
  readonly discogs: DiscogsClient;
  readonly cacheFilePath?: string;
  readonly breaker?: DiscoveryBreakerConfig;
  readonly onSourceError?: (
    source: DiscoverySource,
    method: DiscoveryMethod,
    error: HttpSourceError,
  ) => void;
  readonly onCacheError?: (message: string) => void;
};
