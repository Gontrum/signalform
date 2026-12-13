import { ok, err, type Result } from "@signalform/shared";
import type { DeezerArtist } from "../deezer-client/index.js";
import type { HttpSourceError } from "../http-source.js";
import type {
  ArtistTopAlbum,
  ArtistTopTrack,
  LastFmError,
  SimilarArtist,
  SimilarTrack,
} from "../lastfm-client/index.js";
import {
  toDeezerRadioTracks,
  toDeezerRelatedArtists,
  toDeezerTopAlbums,
  toDeezerTopTracks,
  toLbSimilarArtists,
  toLbSimilarTracks,
  toLbTopAlbums,
  toLbTopTracks,
} from "./core/mappers.js";
import { normalizeName, pickBestMatch } from "./core/normalize.js";
import {
  combineMisses,
  isTransient,
  NONE,
  pickRecording,
  recordingKey,
  type Miss,
} from "./core/results.js";
import {
  createResolutionCache,
  type ResolutionCache,
} from "./resolution-cache.js";
import { createSourceBreaker, type SourceBreaker } from "./source-breaker.js";
import type {
  DiscoveryClient,
  DiscoveryClientDeps,
  DiscoveryMethod,
  DiscoverySource,
} from "./types.js";

const DEFAULT_LIMIT = 50;
const DEEZER_SEARCH_LIMIT = 10;
const DEEZER_ALBUM_FETCH_LIMIT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_OPTIONS = {
  maxEntries: 2000,
  positiveTtlMs: 7 * DAY_MS,
  negativeTtlMs: DAY_MS,
};
const DEFAULT_BREAKER = { failureThreshold: 5, resetTimeoutMs: 60_000 };

type Attempt<T> = Promise<Result<T, Miss>>;

const nonEmpty = <T>(items: readonly T[]): Result<readonly T[], Miss> =>
  items.length > 0 ? ok(items) : err(NONE);

export const createDiscoveryClient = (
  deps: DiscoveryClientDeps,
): DiscoveryClient => {
  const breakerConfig = deps.breaker ?? DEFAULT_BREAKER;
  const breakers: Readonly<Record<DiscoverySource, SourceBreaker>> = {
    deezer: createSourceBreaker(breakerConfig),
    musicbrainz: createSourceBreaker(breakerConfig),
    listenbrainz: createSourceBreaker(breakerConfig),
  };
  const mbArtistCache = createResolutionCache<string>(CACHE_OPTIONS);
  const mbRecordingCache = createResolutionCache<string>(CACHE_OPTIONS);
  const deezerArtistCache = createResolutionCache<DeezerArtist>(CACHE_OPTIONS);

  const call = async <T>(
    source: DiscoverySource,
    method: DiscoveryMethod,
    request: () => Promise<Result<T, HttpSourceError>>,
  ): Attempt<T> => {
    const breaker = breakers[source];
    if (breaker.isOpen()) {
      return err({ kind: "open" });
    }
    const result = await request();
    if (result.ok) {
      breaker.recordSuccess();
      return result;
    }
    if (isTransient(result.error)) {
      breaker.recordFailure();
    } else {
      breaker.recordSuccess();
    }
    if (result.error.type === "NotFoundError") {
      return err(NONE);
    }
    deps.onSourceError?.(source, method, result.error);
    return err({ kind: "error", error: result.error });
  };

  const resolve = async <T>(
    cache: ResolutionCache<T>,
    key: string,
    source: DiscoverySource,
    method: DiscoveryMethod,
    lookup: () => Promise<Result<T | undefined, HttpSourceError>>,
  ): Attempt<T> => {
    if (key === "") {
      const uncached = await call(source, method, lookup);
      if (!uncached.ok) {
        return uncached;
      }
      return uncached.value === undefined ? err(NONE) : ok(uncached.value);
    }
    const cached = cache.get(key);
    if (cached.hit) {
      return cached.value === undefined ? err(NONE) : ok(cached.value);
    }
    const result = await call(source, method, lookup);
    if (result.ok) {
      cache.set(key, result.value);
      return result.value === undefined ? err(NONE) : ok(result.value);
    }
    if (result.error.kind === "none") {
      cache.set(key, undefined);
    }
    return result;
  };

  const resolveMbArtist = (
    artist: string,
    method: DiscoveryMethod,
  ): Attempt<string> =>
    resolve(
      mbArtistCache,
      normalizeName(artist),
      "musicbrainz",
      method,
      async () => {
        const result = await deps.musicBrainz.searchArtist(artist);
        return result.ok
          ? ok(pickBestMatch(artist, result.value)?.mbid)
          : result;
      },
    );

  const resolveMbRecording = (
    artist: string,
    track: string,
    method: DiscoveryMethod,
  ): Attempt<string> => {
    const key = recordingKey(artist, track);
    if (key === "") {
      return Promise.resolve(err(NONE));
    }
    return resolve(mbRecordingCache, key, "musicbrainz", method, async () => {
      const result = await deps.musicBrainz.searchRecording(artist, track);
      return result.ok
        ? ok(pickRecording(artist, track, result.value)?.mbid)
        : result;
    });
  };

  const resolveDeezerArtist = (
    artist: string,
    method: DiscoveryMethod,
  ): Attempt<DeezerArtist> =>
    resolve(
      deezerArtistCache,
      normalizeName(artist),
      "deezer",
      method,
      async () => {
        const result = await deps.deezer.searchArtists(
          artist,
          DEEZER_SEARCH_LIMIT,
        );
        return result.ok ? ok(pickBestMatch(artist, result.value)) : result;
      },
    );

  const withFallback = async <T>(
    primary: () => Attempt<readonly T[]>,
    fallback: () => Attempt<readonly T[]>,
  ): Promise<Result<readonly T[], LastFmError>> => {
    const primaryResult = await primary();
    if (primaryResult.ok) {
      return primaryResult;
    }
    const fallbackResult = await fallback();
    if (fallbackResult.ok) {
      return fallbackResult;
    }
    return err(combineMisses(primaryResult.error, fallbackResult.error));
  };

  const getSimilarArtists: DiscoveryClient["getSimilarArtists"] = (
    artist,
    limit = DEFAULT_LIMIT,
  ) => {
    const method = "getSimilarArtists";
    return withFallback<SimilarArtist>(
      async () => {
        const mbid = await resolveMbArtist(artist, method);
        if (!mbid.ok) {
          return mbid;
        }
        const similar = await call("listenbrainz", method, () =>
          deps.listenBrainz.getSimilarArtists(mbid.value),
        );
        if (!similar.ok) {
          return similar;
        }
        return nonEmpty(toLbSimilarArtists(similar.value, limit));
      },
      async () => {
        const deezerArtist = await resolveDeezerArtist(artist, method);
        if (!deezerArtist.ok) {
          return deezerArtist;
        }
        const related = await call("deezer", method, () =>
          deps.deezer.getRelatedArtists(deezerArtist.value.id, limit),
        );
        if (!related.ok) {
          return related;
        }
        return nonEmpty(toDeezerRelatedArtists(related.value, limit));
      },
    );
  };

  const getSimilarTracks: DiscoveryClient["getSimilarTracks"] = (
    artist,
    track,
    limit = DEFAULT_LIMIT,
  ) => {
    const method = "getSimilarTracks";
    return withFallback<SimilarTrack>(
      async () => {
        const mbid = await resolveMbRecording(artist, track, method);
        if (!mbid.ok) {
          return mbid;
        }
        const similar = await call("listenbrainz", method, () =>
          deps.listenBrainz.getSimilarRecordings(mbid.value),
        );
        if (!similar.ok) {
          return similar;
        }
        return nonEmpty(toLbSimilarTracks(similar.value, artist, track, limit));
      },
      async () => {
        const deezerArtist = await resolveDeezerArtist(artist, method);
        if (!deezerArtist.ok) {
          return deezerArtist;
        }
        const radio = await call("deezer", method, () =>
          deps.deezer.getArtistRadio(deezerArtist.value.id, limit),
        );
        if (!radio.ok) {
          return radio;
        }
        return nonEmpty(toDeezerRadioTracks(radio.value, artist, track, limit));
      },
    );
  };

  const getArtistTopTracks: DiscoveryClient["getArtistTopTracks"] = (
    artist,
    limit = DEFAULT_LIMIT,
  ) => {
    const method = "getArtistTopTracks";
    return withFallback<ArtistTopTrack>(
      async () => {
        const deezerArtist = await resolveDeezerArtist(artist, method);
        if (!deezerArtist.ok) {
          return deezerArtist;
        }
        const tracks = await call("deezer", method, () =>
          deps.deezer.getArtistTopTracks(deezerArtist.value.id, limit),
        );
        if (!tracks.ok) {
          return tracks;
        }
        return nonEmpty(toDeezerTopTracks(tracks.value, limit));
      },
      async () => {
        const mbid = await resolveMbArtist(artist, method);
        if (!mbid.ok) {
          return mbid;
        }
        const recordings = await call("listenbrainz", method, () =>
          deps.listenBrainz.getTopRecordingsForArtist(mbid.value),
        );
        if (!recordings.ok) {
          return recordings;
        }
        return nonEmpty(toLbTopTracks(recordings.value, limit));
      },
    );
  };

  const getArtistTopAlbums: DiscoveryClient["getArtistTopAlbums"] = (
    artist,
    limit = DEFAULT_LIMIT,
  ) => {
    const method = "getArtistTopAlbums";
    return withFallback<ArtistTopAlbum>(
      async () => {
        const deezerArtist = await resolveDeezerArtist(artist, method);
        if (!deezerArtist.ok) {
          return deezerArtist;
        }
        const albums = await call("deezer", method, () =>
          deps.deezer.getArtistAlbums(
            deezerArtist.value.id,
            DEEZER_ALBUM_FETCH_LIMIT,
          ),
        );
        if (!albums.ok) {
          return albums;
        }
        return nonEmpty(
          toDeezerTopAlbums(albums.value, deezerArtist.value.name, limit),
        );
      },
      async () => {
        const mbid = await resolveMbArtist(artist, method);
        if (!mbid.ok) {
          return mbid;
        }
        const releaseGroups = await call("listenbrainz", method, () =>
          deps.listenBrainz.getTopReleaseGroupsForArtist(mbid.value),
        );
        if (!releaseGroups.ok) {
          return releaseGroups;
        }
        return nonEmpty(toLbTopAlbums(releaseGroups.value, limit));
      },
    );
  };

  return {
    getSimilarTracks,
    getSimilarArtists,
    getArtistTopTracks,
    getArtistTopAlbums,
  };
};
