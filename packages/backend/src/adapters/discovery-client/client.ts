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
import type { MusicBrainzRecording } from "../musicbrainz-client/index.js";
import {
  normalizeName,
  pickBestMatch,
  positionToMatch,
  rankAlbumsByFans,
  scoresToMatches,
} from "./core/normalize.js";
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
const NOT_FOUND_CODE = 6;
const DEEZER_SEARCH_LIMIT = 10;
const DEEZER_ALBUM_FETCH_LIMIT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_OPTIONS = {
  maxEntries: 2000,
  positiveTtlMs: 7 * DAY_MS,
  negativeTtlMs: DAY_MS,
};
const DEFAULT_BREAKER = { failureThreshold: 5, resetTimeoutMs: 60_000 };

type Miss =
  | { readonly kind: "none" }
  | { readonly kind: "open" }
  | { readonly kind: "error"; readonly error: HttpSourceError };

type Attempt<T> = Promise<Result<T, Miss>>;

const NONE: Miss = { kind: "none" };

const isTransient = (error: HttpSourceError): boolean =>
  error.type === "NetworkError" ||
  error.type === "TimeoutError" ||
  error.type === "RateLimitError" ||
  (error.type === "ApiError" && error.code >= 500);

const toLastFmError = (error: HttpSourceError): LastFmError =>
  error.type === "NotFoundError"
    ? { type: "NotFoundError", code: NOT_FOUND_CODE, message: error.message }
    : error;

const combineMisses = (primary: Miss, fallback: Miss): LastFmError => {
  if (primary.kind === "open" && fallback.kind === "open") {
    return {
      type: "CircuitOpenError",
      message: "All discovery sources are unavailable (circuits open)",
    };
  }
  if (fallback.kind === "error") {
    return toLastFmError(fallback.error);
  }
  if (primary.kind === "error") {
    return toLastFmError(primary.error);
  }
  return {
    type: "NotFoundError",
    code: NOT_FOUND_CODE,
    message: "No discovery results found",
  };
};

const nonEmpty = <T>(items: readonly T[]): Result<readonly T[], Miss> =>
  items.length > 0 ? ok(items) : err(NONE);

const byScoreDesc = <T extends { readonly score: number }>(
  items: readonly T[],
): readonly T[] => [...items].sort((a, b) => b.score - a.score);

const pickRecording = (
  artist: string,
  track: string,
  recordings: readonly MusicBrainzRecording[],
): MusicBrainzRecording | undefined => {
  const artistKey = normalizeName(artist);
  const titleKey = normalizeName(track);
  if (artistKey === "" || titleKey === "") {
    return undefined;
  }
  return recordings.find(
    (recording) =>
      normalizeName(recording.artist) === artistKey &&
      normalizeName(recording.title) === titleKey,
  );
};

const recordingKey = (artist: string, track: string): string => {
  const artistKey = normalizeName(artist);
  const trackKey = normalizeName(track);
  return artistKey === "" || trackKey === ""
    ? ""
    : `${artistKey}\u0000${trackKey}`;
};

const isSeedTrack =
  (artist: string, track: string) =>
  (candidate: { readonly artist: string; readonly name: string }): boolean =>
    normalizeName(candidate.artist) === normalizeName(artist) &&
    normalizeName(candidate.name) === normalizeName(track);

const durationOrUndefined = (seconds: number): number | undefined =>
  seconds > 0 ? seconds : undefined;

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
  ): Attempt<string> =>
    resolve(
      mbRecordingCache,
      recordingKey(artist, track),
      "musicbrainz",
      method,
      async () => {
        const result = await deps.musicBrainz.searchRecording(artist, track);
        return result.ok
          ? ok(pickRecording(artist, track, result.value)?.mbid)
          : result;
      },
    );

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
        const sorted = byScoreDesc(similar.value);
        const matches = scoresToMatches(sorted.map((entry) => entry.score));
        return nonEmpty(
          sorted.slice(0, limit).map((entry, index) => ({
            name: entry.name,
            mbid: entry.mbid,
            match: matches[index] ?? 0,
            url: `https://listenbrainz.org/artist/${entry.mbid}/`,
          })),
        );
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
        const kept = related.value.slice(0, limit);
        return nonEmpty(
          kept.map((entry, index) => ({
            name: entry.name,
            match: positionToMatch(index, kept.length),
            url: entry.link,
          })),
        );
      },
    );
  };

  const getSimilarTracks: DiscoveryClient["getSimilarTracks"] = (
    artist,
    track,
    limit = DEFAULT_LIMIT,
  ) => {
    const method = "getSimilarTracks";
    const isSeed = isSeedTrack(artist, track);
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
        const sorted = byScoreDesc(
          similar.value.filter((entry) => !isSeed(entry)),
        );
        const matches = scoresToMatches(sorted.map((entry) => entry.score));
        return nonEmpty(
          sorted.slice(0, limit).map((entry, index) => ({
            name: entry.name,
            artist: entry.artist,
            mbid: entry.mbid,
            match: matches[index] ?? 0,
            url: `https://musicbrainz.org/recording/${entry.mbid}`,
          })),
        );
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
        const kept = radio.value
          .map((entry) => ({
            ...entry,
            name: entry.title,
            artist: entry.artistName,
          }))
          .filter((entry) => !isSeed(entry))
          .slice(0, limit);
        return nonEmpty(
          kept.map((entry, index) => ({
            name: entry.name,
            artist: entry.artist,
            match: positionToMatch(index, kept.length),
            duration: durationOrUndefined(entry.durationSec),
            url: entry.link,
          })),
        );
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
        return nonEmpty(
          tracks.value.slice(0, limit).map((entry) => ({
            name: entry.title,
            artist: entry.artistName,
            playcount: entry.rank,
            listeners: 0,
            url: entry.link,
          })),
        );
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
        return nonEmpty(
          recordings.value.slice(0, limit).map((entry) => ({
            name: entry.name,
            artist: entry.artist,
            mbid: entry.mbid,
            playcount: entry.listenCount,
            listeners: entry.userCount,
            url: `https://musicbrainz.org/recording/${entry.mbid}`,
          })),
        );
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
          rankAlbumsByFans(albums.value)
            .slice(0, limit)
            .map((entry) => ({
              name: entry.title,
              artist: deezerArtist.value.name,
              playcount: entry.fans,
              url: entry.link,
            })),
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
        return nonEmpty(
          releaseGroups.value.slice(0, limit).map((entry) => ({
            name: entry.name,
            artist: entry.artist,
            mbid: entry.mbid,
            playcount: entry.listenCount,
            url: `https://musicbrainz.org/release-group/${entry.mbid}`,
          })),
        );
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
