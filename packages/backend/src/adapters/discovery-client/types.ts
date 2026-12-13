import type { DeezerClient } from "../deezer-client/index.js";
import type { HttpSourceError } from "../http-source.js";
import type { LastFmClient } from "../lastfm-client/index.js";
import type { ListenBrainzClient } from "../listenbrainz-client/index.js";
import type { MusicBrainzClient } from "../musicbrainz-client/index.js";
import type { WikimediaClient } from "../wikimedia-client/index.js";

export type DiscoverySource =
  "deezer" | "musicbrainz" | "listenbrainz" | "wikimedia";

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

export type DiscoveryClient = Pick<
  LastFmClient,
  DiscoveryMethod | ListenBrainzWriteMethod | "getUserNeighbours"
>;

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
  readonly getListenBrainzCredentials: () => ListenBrainzCredentials;
  readonly breaker?: DiscoveryBreakerConfig;
  readonly onSourceError?: (
    source: DiscoverySource,
    method: DiscoveryMethod,
    error: HttpSourceError,
  ) => void;
};
