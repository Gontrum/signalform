import { ok, err, fromThrowable, type Result } from "@signalform/shared";
import fs from "node:fs";
import type { Language } from "../../infrastructure/config/index.js";
import type { DeezerArtist } from "../deezer-client/index.js";
import type {
  MusicBrainzEntityDetails,
  MusicBrainzReleaseGroup,
} from "../musicbrainz-client/index.js";
import type {
  DiscogsArtistProfile,
  DiscogsError,
} from "../discogs-client/index.js";
import { writeFileAtomic } from "../../infrastructure/jsonFileStore.js";
import type { HttpSourceError } from "../http-source.js";
import { pickReleaseGroup, pickSitelink } from "./core/info.js";
import { createDebouncedTask } from "./cache-persistence.js";
import {
  parseCacheSnapshot,
  restoreEntries,
  serializeCacheSnapshot,
  type CacheSnapshot,
  type PersistedEntry,
} from "./core/persistent-cache.js";
import {
  exactDiscogsArtist,
  exactDiscogsMaster,
} from "./core/discogs-matches.js";
import {
  isListenArray,
  isMusicBrainzDetails,
  isMusicBrainzReleaseGroup,
  toHttpSourceError,
} from "./core/guards.js";
import {
  albumLookupName,
  artistInfoFromDiscogs,
  artistInfoFromIdentity,
  discogsArtistBio,
  mergeAlbumInfoSources,
  mergeArtistInfoSources,
  needsDiscogsAlbumInfo,
  needsDiscogsText,
  needsMbDetails,
  toDiscogsAlbumInfo,
  type DiscogsAlbumInfo,
} from "./core/info-merge.js";
import {
  recommendedTracksFromSimilarArtists,
  selectFallbackArtists,
  type SeedSimilarArtists,
} from "./core/recommended-fallback.js";
import {
  periodToLbRange,
  toRecommendedTracks,
  toUserTopArtists,
  toUserTopTracks,
} from "./core/user-stats.js";
import {
  topArtistsFromListens,
  topTracksFromListens,
} from "./core/listen-stats.js";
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
import {
  pickTagPlaylist,
  rankGenreMatches,
  toDeezerTagTracks,
  toLbTagTracks,
} from "./core/tags.js";
import {
  firstListenPage,
  nextListenPage,
  type ListenPageLimits,
  type ListenPageStep,
} from "./core/listen-paging.js";
import { createListenBrainzUserMethods } from "./listenbrainz-user.js";
import {
  createDeadline,
  mapWithinDeadline,
  type Deadline,
} from "./bounded-map.js";
import { createSourceBreaker, type SourceBreaker } from "./source-breaker.js";
import type { LbListen, LbTopRecording } from "../listenbrainz-client/index.js";
import type {
  ArtistTopAlbum,
  ArtistTopTrack,
  DiscoveryClient,
  DiscoveryClientDeps,
  DiscoveryError,
  DiscoveryMethod,
  DiscoverySource,
  RecommendedTrack,
  SimilarArtist,
  SimilarTrack,
  TagTopTrack,
} from "./types.js";

const DEFAULT_LIMIT = 50;
const MAX_LISTENS_FALLBACK = 1000;
const LISTEN_PAGE_SIZE = 100;
const MAX_LISTEN_PAGES = 10;
const LISTEN_PAGE_LIMITS: ListenPageLimits = {
  maxListens: MAX_LISTENS_FALLBACK,
  maxPages: MAX_LISTEN_PAGES,
  pageSize: LISTEN_PAGE_SIZE,
};
const RECOMMENDATION_OVERFETCH = 2;
const LISTEN_HISTORY_CACHE_TTL_MS = 60 * 60 * 1000;
const PERSISTED_CACHE_MAX_ENTRIES = 2000;
const DEFAULT_TAG_SEARCH_LIMIT = 10;
const DEEZER_SEARCH_LIMIT = 10;
const DEEZER_ALBUM_FETCH_LIMIT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_OPTIONS = {
  maxEntries: 2000,
  positiveTtlMs: 90 * DAY_MS,
  negativeTtlMs: DAY_MS,
};
const FALLBACK_SEED_ARTISTS = 5;
const FALLBACK_RELATED_ARTISTS = 20;
const FALLBACK_CONCURRENCY = 4;
const FALLBACK_BUDGET_MS = 12_000;
const FALLBACK_CACHE_TTL_MS = 60 * 60 * 1000;
const FALLBACK_CACHE_MAX_ENTRIES = 8;
const GENRE_LIST_TTL_MS = 7 * DAY_MS;
const GENRE_LIST_KEY = "all";
const DEFAULT_BREAKER = { failureThreshold: 5, resetTimeoutMs: 60_000 };
const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number";
type Attempt<T> = Promise<Result<T, Miss>>;

const nonEmpty = <T>(items: readonly T[]): Result<readonly T[], Miss> =>
  items.length > 0 ? ok(items) : err(NONE);

export const createDiscoveryClient = (
  deps: DiscoveryClientDeps,
): DiscoveryClient => {
  const breakerConfig = deps.breaker ?? DEFAULT_BREAKER;
  const breakers: Readonly<Record<DiscoverySource, SourceBreaker>> = {
    deezer: createSourceBreaker(breakerConfig),
    discogs: createSourceBreaker(breakerConfig),
    musicbrainz: createSourceBreaker(breakerConfig),
    listenbrainz: createSourceBreaker(breakerConfig),
    wikimedia: createSourceBreaker(breakerConfig),
  };
  const mbArtistCache = createResolutionCache<string>(CACHE_OPTIONS);
  const mbRecordingCache = createResolutionCache<string>(CACHE_OPTIONS);
  const mbArtistDetailsCache =
    createResolutionCache<MusicBrainzEntityDetails>(CACHE_OPTIONS);
  const mbReleaseGroupCache =
    createResolutionCache<MusicBrainzEntityDetails>(CACHE_OPTIONS);
  const mbReleaseGroupResolutionCache =
    createResolutionCache<MusicBrainzReleaseGroup>(CACHE_OPTIONS);
  const deezerArtistCache = createResolutionCache<DeezerArtist>(CACHE_OPTIONS);
  const deezerTagPlaylistCache = createResolutionCache<number>(CACHE_OPTIONS);
  const listenHistoryCache = createResolutionCache<readonly LbListen[]>({
    maxEntries: 1,
    positiveTtlMs: LISTEN_HISTORY_CACHE_TTL_MS,
    negativeTtlMs: LISTEN_HISTORY_CACHE_TTL_MS,
  });
  const genreListCache = createResolutionCache<readonly string[]>({
    maxEntries: 1,
    positiveTtlMs: GENRE_LIST_TTL_MS,
    negativeTtlMs: 0,
  });
  const recommendedFallbackCache = createResolutionCache<
    readonly RecommendedTrack[]
  >({
    maxEntries: FALLBACK_CACHE_MAX_ENTRIES,
    positiveTtlMs: FALLBACK_CACHE_TTL_MS,
    negativeTtlMs: 0,
  });
  const discogsArtistCache = createResolutionCache<number>(CACHE_OPTIONS);
  const discogsMasterCache = createResolutionCache<number>(CACHE_OPTIONS);
  const entriesOf = <T>(
    cache: ResolutionCache<T>,
  ): readonly PersistedEntry<unknown>[] =>
    cache.entries().map(([key, entry]) => [
      key,
      {
        ...(entry.value !== undefined ? { value: entry.value } : {}),
        expiresAt: entry.expiresAt,
      },
    ]);

  const buildSnapshot = (): CacheSnapshot => ({
    mbArtists: entriesOf(mbArtistCache),
    mbRecordings: entriesOf(mbRecordingCache),
    mbArtistDetails: entriesOf(mbArtistDetailsCache),
    mbReleaseGroups: entriesOf(mbReleaseGroupCache),
    mbReleaseGroupResolutions: entriesOf(mbReleaseGroupResolutionCache),
    discogsArtists: entriesOf(discogsArtistCache),
    discogsMasters: entriesOf(discogsMasterCache),
    listenCounts: entriesOf(listenHistoryCache),
  });

  const persist = (): void => {
    if (deps.cacheFilePath === undefined) {
      return;
    }
    const written = writeFileAtomic(
      deps.cacheFilePath,
      serializeCacheSnapshot(buildSnapshot()),
      ".signalform-discovery-cache",
    );
    if (!written.ok) {
      deps.onCacheError?.(
        `Could not write discovery cache ${deps.cacheFilePath}: ${written.error}`,
      );
    }
  };

  const persistence = createDebouncedTask(persist, 250);
  const schedulePersist = (): void => {
    if (deps.cacheFilePath !== undefined) {
      persistence.schedule();
    }
  };

  const loadPersistedCaches = (filePath: string): void => {
    if (!fs.existsSync(filePath)) {
      return;
    }
    const raw = fromThrowable(
      () => fs.readFileSync(filePath, "utf8"),
      (error): string =>
        error instanceof Error ? error.message : String(error),
    );
    const parsed = raw.ok
      ? parseCacheSnapshot(raw.value, Date.now(), PERSISTED_CACHE_MAX_ENTRIES)
      : raw;
    if (!parsed.ok) {
      deps.onCacheError?.(
        `Could not load discovery cache ${filePath}: ${parsed.error}`,
      );
      return;
    }
    restoreCache(mbArtistCache, parsed.value["mbArtists"] ?? [], isString);
    restoreCache(
      mbRecordingCache,
      parsed.value["mbRecordings"] ?? [],
      isString,
    );
    restoreCache(
      mbArtistDetailsCache,
      parsed.value["mbArtistDetails"] ?? [],
      isMusicBrainzDetails,
    );
    restoreCache(
      mbReleaseGroupCache,
      parsed.value["mbReleaseGroups"] ?? [],
      isMusicBrainzDetails,
    );
    restoreCache(
      mbReleaseGroupResolutionCache,
      parsed.value["mbReleaseGroupResolutions"] ?? [],
      isMusicBrainzReleaseGroup,
    );
    restoreCache(
      discogsArtistCache,
      parsed.value["discogsArtists"] ?? [],
      isNumber,
    );
    restoreCache(
      discogsMasterCache,
      parsed.value["discogsMasters"] ?? [],
      isNumber,
    );
    const restoredListens = restoreEntries(
      parsed.value["listenCounts"] ?? [],
      isListenArray,
    );
    listenHistoryCache.restore(
      restoredListens.flatMap(([key, entry]) =>
        entry.value === undefined
          ? []
          : [[key, { value: entry.value, expiresAt: entry.expiresAt }]],
      ),
    );
  };

  const restoreCache = <T>(
    cache: ResolutionCache<T>,
    entries: readonly PersistedEntry<unknown>[],
    isValue: (value: unknown) => value is T,
  ): void => {
    cache.restore(
      restoreEntries(entries, isValue).map(([key, entry]) => [
        key,
        { value: entry.value, expiresAt: entry.expiresAt },
      ]),
    );
  };

  if (deps.cacheFilePath !== undefined) {
    loadPersistedCaches(deps.cacheFilePath);
  }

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
    if (result.error.type === "NotConfigured") {
      return err({ kind: "error", error: result.error });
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
      schedulePersist();
      return result.value === undefined ? err(NONE) : ok(result.value);
    }
    if (result.error.kind === "none") {
      cache.set(key, undefined);
      schedulePersist();
    }
    return result;
  };

  const resolveMusicBrainzDetails = (
    cache: ResolutionCache<MusicBrainzEntityDetails>,
    mbid: string,
    method: DiscoveryMethod,
    request: () => Promise<Result<MusicBrainzEntityDetails, HttpSourceError>>,
  ): Attempt<MusicBrainzEntityDetails> => {
    const cached = cache.get(mbid);
    if (cached.hit && cached.value !== undefined) {
      return Promise.resolve(ok(cached.value));
    }
    return call("musicbrainz", method, request).then((result) => {
      if (result.ok) {
        cache.set(mbid, result.value);
        schedulePersist();
      }
      return result;
    });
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

  const resolveMbReleaseGroup = (
    artist: string,
    album: string,
    method: DiscoveryMethod,
  ): Attempt<MusicBrainzReleaseGroup> => {
    const key = recordingKey(artist, album);
    if (key === "") {
      return Promise.resolve(err(NONE));
    }
    return resolve(
      mbReleaseGroupResolutionCache,
      key,
      "musicbrainz",
      method,
      async () => {
        const groups = await deps.musicBrainz.searchReleaseGroup(artist, album);
        return groups.ok
          ? ok(pickReleaseGroup(artist, album, groups.value))
          : groups;
      },
    );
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

  const resolveDeezerTagPlaylist = (
    tag: string,
    method: DiscoveryMethod,
  ): Attempt<number> =>
    resolve(
      deezerTagPlaylistCache,
      normalizeName(tag),
      "deezer",
      method,
      async () => {
        const result = await deps.deezer.searchPlaylists(
          tag,
          DEEZER_SEARCH_LIMIT,
        );
        return result.ok ? ok(pickTagPlaylist(tag, result.value)?.id) : result;
      },
    );

  const loadGenreNames = async (
    method: DiscoveryMethod,
  ): Attempt<readonly string[]> => {
    const cached = genreListCache.get(GENRE_LIST_KEY);
    if (cached.hit && cached.value !== undefined) {
      return ok(cached.value);
    }
    const result = await call("musicbrainz", method, () =>
      deps.musicBrainz.getGenreNames(),
    );
    if (result.ok) {
      genreListCache.set(GENRE_LIST_KEY, result.value);
    }
    return result;
  };

  const getListenHistory = async (
    username: string,
    method: "getUserTopArtists" | "getUserTopTracks" | "getRecommendedTracks",
  ): Attempt<readonly LbListen[]> => {
    const cacheKey = username;
    const cached = listenHistoryCache.get(cacheKey);
    if (cached.hit && cached.value !== undefined) {
      return ok(cached.value);
    }
    const fetchPage = async (
      step: ListenPageStep,
      collected: readonly LbListen[],
    ): Promise<Result<readonly LbListen[], HttpSourceError>> => {
      if (step.done) {
        return ok(collected);
      }
      const request = step.next;
      const batch = await deps.listenBrainz.getUserListens(
        username,
        request.count,
        request.maxTs,
      );
      if (!batch.ok) {
        return batch;
      }
      const next = [...collected, ...batch.value];
      return fetchPage(
        nextListenPage(request, batch.value, next.length, LISTEN_PAGE_LIMITS),
        next,
      );
    };
    const result = await call("listenbrainz", method, () =>
      fetchPage(firstListenPage(LISTEN_PAGE_LIMITS), []),
    );
    if (result.ok) {
      listenHistoryCache.set(cacheKey, result.value);
      schedulePersist();
    }
    return result;
  };

  const withFallback = async <T>(
    primary: () => Attempt<readonly T[]>,
    fallback: () => Attempt<readonly T[]>,
  ): Promise<Result<readonly T[], DiscoveryError>> => {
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

  const getTagTopTracks: DiscoveryClient["getTagTopTracks"] = async (
    tag,
    page = 1,
    limit = DEFAULT_LIMIT,
  ) => {
    const method = "getTagTopTracks";
    const result = await withFallback<TagTopTrack>(
      // LB radio is randomized per call, so `page` has no meaning on this path.
      async () => {
        const radio = await call("listenbrainz", method, () =>
          deps.listenBrainz.getTagRadioRecordings(tag, limit * 2),
        );
        if (!radio.ok) {
          return radio;
        }
        if (radio.value.length === 0) {
          return err(NONE);
        }
        const metadata = await call("listenbrainz", method, () =>
          deps.listenBrainz.getRecordingMetadata(radio.value),
        );
        if (!metadata.ok) {
          return metadata;
        }
        return nonEmpty(toLbTagTracks(radio.value, metadata.value, limit));
      },
      async () => {
        const playlistId = await resolveDeezerTagPlaylist(tag, method);
        if (!playlistId.ok) {
          return playlistId;
        }
        const tracks = await call("deezer", method, () =>
          deps.deezer.getPlaylistTracks(
            playlistId.value,
            limit,
            Math.max(0, page - 1) * limit,
          ),
        );
        if (!tracks.ok) {
          return tracks;
        }
        return nonEmpty(toDeezerTagTracks(tracks.value, limit));
      },
    );
    // Callers treat an empty list as "unknown tag".
    return !result.ok && result.error.type === "NotFoundError"
      ? ok([])
      : result;
  };

  const searchTags: DiscoveryClient["searchTags"] = async (
    query,
    limit = DEFAULT_TAG_SEARCH_LIMIT,
  ) => {
    const genres = await loadGenreNames("searchTags");
    if (!genres.ok) {
      return err(combineMisses(genres.error, genres.error));
    }
    return ok(rankGenreMatches(query, genres.value, limit));
  };

  const discogsCall = <T>(
    method: DiscoveryMethod,
    request: () => Promise<Result<T, DiscogsError>>,
  ): Attempt<T> =>
    call("discogs", method, async () => {
      const result = await request();
      return result.ok ? result : err(toHttpSourceError(result.error));
    });

  const resolveDiscogsArtist = (
    name: string,
    method: DiscoveryMethod,
    knownId?: number,
  ): Attempt<number> => {
    if (knownId !== undefined) {
      return Promise.resolve(ok(knownId));
    }
    const key = normalizeName(name);
    if (key === "") {
      return Promise.resolve(err(NONE));
    }
    return resolve(
      discogsArtistCache,
      `discogs-artist:${key}`,
      "discogs",
      method,
      async () => {
        const search = await deps.discogs.searchArtists(name);
        return search.ok
          ? ok(exactDiscogsArtist(name, search.value)?.id)
          : err(toHttpSourceError(search.error));
      },
    );
  };

  const getDiscogsArtistProfile = async (
    name: string,
    method: DiscoveryMethod,
    knownId?: number,
  ): Attempt<DiscogsArtistProfile> => {
    const id = await resolveDiscogsArtist(name, method, knownId);
    if (!id.ok) {
      return id;
    }
    return discogsCall(method, () => deps.discogs.getArtistProfile(id.value));
  };

  const resolveDiscogsMaster = (
    artist: string,
    title: string,
    method: DiscoveryMethod,
    knownId?: number,
  ): Attempt<number> => {
    if (knownId !== undefined) {
      return Promise.resolve(ok(knownId));
    }
    const key = recordingKey(artist, title);
    if (key === "") {
      return Promise.resolve(err(NONE));
    }
    return resolve(
      discogsMasterCache,
      `discogs-master:${key}`,
      "discogs",
      method,
      async () => {
        const search = await deps.discogs.searchMasters(artist, title);
        return search.ok
          ? ok(exactDiscogsMaster(artist, title, search.value)?.id)
          : err(toHttpSourceError(search.error));
      },
    );
  };

  const getDiscogsAlbumInfo = async (
    artist: string,
    title: string,
    knownId: number | undefined,
    method: DiscoveryMethod,
  ): Promise<DiscogsAlbumInfo> => {
    const id = await resolveDiscogsMaster(artist, title, method, knownId);
    if (!id.ok) {
      return toDiscogsAlbumInfo(id);
    }
    return toDiscogsAlbumInfo(
      await discogsCall(method, () => deps.discogs.getMaster(id.value)),
    );
  };

  const fetchExtract = async (
    wikidataId: string | undefined,
    language: Language,
    method: DiscoveryMethod,
  ): Promise<string | undefined> => {
    if (wikidataId === undefined) {
      return undefined;
    }
    const sitelinks = await call("wikimedia", method, () =>
      deps.wikimedia.getSitelinks(wikidataId, [language, "en"]),
    );
    if (!sitelinks.ok) {
      return undefined;
    }
    const sitelink = pickSitelink(sitelinks.value, language);
    if (sitelink === undefined) {
      return undefined;
    }
    const extract = await call("wikimedia", method, () =>
      deps.wikimedia.getIntroExtract(sitelink.language, sitelink.title),
    );
    return extract.ok ? extract.value.extract : undefined;
  };

  const getArtistInfo: DiscoveryClient["getArtistInfo"] = async (
    artist,
    language = "en",
  ) => {
    const method = "getArtistInfo";
    const mbid = await resolveMbArtist(artist, method);
    const listenBrainz = mbid.ok
      ? await call("listenbrainz", method, () =>
          deps.listenBrainz.getArtistMetadata(mbid.value),
        )
      : undefined;
    const lbMetadata = listenBrainz?.ok ? listenBrainz.value : undefined;
    const mbDetails =
      mbid.ok && needsMbDetails(lbMetadata)
        ? await resolveMusicBrainzDetails(
            mbArtistDetailsCache,
            mbid.value,
            method,
            () => deps.musicBrainz.getArtistDetails(mbid.value),
          )
        : undefined;
    const identity = mergeArtistInfoSources({
      artist,
      mbid,
      ...(lbMetadata !== undefined ? { lbMetadata } : {}),
      ...(mbDetails !== undefined ? { mbDetails } : {}),
    });
    if (!identity.ok) {
      return artistInfoFromDiscogs(
        identity.error,
        await getDiscogsArtistProfile(artist, method),
      );
    }
    const wikiText = await fetchExtract(
      identity.value.wikidataId,
      language,
      method,
    );
    const profile = needsDiscogsText(wikiText)
      ? await getDiscogsArtistProfile(
          identity.value.name,
          method,
          identity.value.discogsId,
        )
      : undefined;
    const discogsBio = profile?.ok
      ? discogsArtistBio(profile.value)
      : undefined;
    return ok(artistInfoFromIdentity(identity.value, wikiText, discogsBio));
  };

  const getAlbumInfo: DiscoveryClient["getAlbumInfo"] = async (
    artist,
    album,
    language = "en",
  ) => {
    const method = "getAlbumInfo";
    const releaseGroup = await resolveMbReleaseGroup(artist, album, method);
    const mbDetails = releaseGroup.ok
      ? await resolveMusicBrainzDetails(
          mbReleaseGroupCache,
          releaseGroup.value.mbid,
          method,
          () =>
            deps.musicBrainz.getReleaseGroupDetails(releaseGroup.value.mbid),
        )
      : undefined;
    const details = mbDetails?.ok ? mbDetails.value : undefined;
    const extract =
      details === undefined
        ? undefined
        : await fetchExtract(details.wikidataId, language, method);
    const discogs = needsDiscogsAlbumInfo(extract, details)
      ? await getDiscogsAlbumInfo(
          artist,
          albumLookupName(album, details),
          details?.discogsId,
          method,
        )
      : { tags: [] };
    return mergeAlbumInfoSources({
      album,
      releaseGroup,
      ...(mbDetails !== undefined ? { mbDetails } : {}),
      ...(extract !== undefined ? { extract } : {}),
      discogs,
    });
  };

  const userMethods = createListenBrainzUserMethods({
    listenBrainz: deps.listenBrainz,
    getCredentials: deps.getListenBrainzCredentials,
    call,
  });

  const userStatsWithListenFallback = async <S, T>(
    method: "getUserTopArtists" | "getUserTopTracks",
    fetchStats: (
      username: string,
    ) => Promise<Result<readonly S[], HttpSourceError>>,
    fromStats: (stats: readonly S[]) => readonly T[],
    fromListens: (
      listens: readonly LbListen[],
      nowSeconds: number,
    ) => readonly T[],
  ): Promise<Result<readonly T[], DiscoveryError>> => {
    const username = deps.getListenBrainzCredentials().username;
    if (username === undefined) {
      return ok([]);
    }
    const stats = await call("listenbrainz", method, () =>
      fetchStats(username),
    );
    if (!stats.ok) {
      return err(combineMisses(stats.error, stats.error));
    }
    if (stats.value.length > 0) {
      return ok(fromStats(stats.value));
    }
    const listens = await getListenHistory(username, method);
    return listens.ok
      ? ok(fromListens(listens.value, Math.floor(Date.now() / 1000)))
      : err(combineMisses(listens.error, listens.error));
  };

  const getUserTopArtists: DiscoveryClient["getUserTopArtists"] = (
    _username,
    period,
    limit = DEFAULT_LIMIT,
  ) =>
    userStatsWithListenFallback(
      "getUserTopArtists",
      (username) =>
        deps.listenBrainz.getUserTopArtists(
          username,
          periodToLbRange(period),
          limit,
        ),
      toUserTopArtists,
      (listens, now) => topArtistsFromListens(listens, period, now, limit),
    );

  const getUserTopTracks: DiscoveryClient["getUserTopTracks"] = (
    _username,
    period,
    limit = DEFAULT_LIMIT,
  ) =>
    userStatsWithListenFallback(
      "getUserTopTracks",
      (username) =>
        deps.listenBrainz.getUserTopRecordings(
          username,
          periodToLbRange(period),
          limit,
        ),
      toUserTopTracks,
      (listens, now) => topTracksFromListens(listens, period, now, limit),
    );

  const recommendedFromListens = async (
    username: string,
    limit: number,
    deadline: Deadline,
  ): Promise<
    Result<
      {
        readonly tracks: readonly RecommendedTrack[];
        readonly complete: boolean;
      },
      DiscoveryError
    >
  > => {
    const listens = await getListenHistory(username, "getRecommendedTracks");
    if (!listens.ok) {
      return err(combineMisses(listens.error, listens.error));
    }
    const seedArtists = topArtistsFromListens(
      listens.value,
      undefined,
      Math.floor(Date.now() / 1000),
      FALLBACK_SEED_ARTISTS,
    );
    const similarBySeed = await mapWithinDeadline(
      seedArtists,
      FALLBACK_CONCURRENCY,
      deadline,
      async (artist) => {
        const mbid = await resolveMbArtist(artist.name, "getRecommendedTracks");
        const result = mbid.ok
          ? await call("listenbrainz", "getRecommendedTracks", () =>
              deps.listenBrainz.getSimilarArtists(mbid.value),
            )
          : undefined;
        return result?.ok ? result.value : [];
      },
    );
    const seeds: readonly SeedSimilarArtists[] = seedArtists.map(
      (artist, index) => ({
        seed: artist.name,
        similar: similarBySeed.results[index] ?? [],
      }),
    );
    const relatedArtists = selectFallbackArtists(
      seeds,
      FALLBACK_RELATED_ARTISTS,
    );
    const recordingsByArtist = await mapWithinDeadline(
      relatedArtists,
      FALLBACK_CONCURRENCY,
      deadline,
      async (artist) => {
        const result = await call("listenbrainz", "getRecommendedTracks", () =>
          deps.listenBrainz.getTopRecordingsForArtist(artist.mbid),
        );
        return result.ok ? result.value : [];
      },
    );
    const tracks = recordingsByArtist.results.flatMap(
      (recordings): readonly LbTopRecording[] => recordings ?? [],
    );
    return ok({
      tracks: recommendedTracksFromSimilarArtists(tracks, limit),
      complete: similarBySeed.complete && recordingsByArtist.complete,
    });
  };

  const getRecommendedTracks: DiscoveryClient["getRecommendedTracks"] = async (
    limit = DEFAULT_LIMIT,
  ) => {
    const username = deps.getListenBrainzCredentials().username;
    if (username === undefined) {
      return ok([]);
    }
    const cacheKey = `${username}\u0000${limit}`;
    const cached = recommendedFallbackCache.get(cacheKey);
    if (cached.hit && cached.value !== undefined) {
      return ok(cached.value);
    }
    const recommendations = await call(
      "listenbrainz",
      "getRecommendedTracks",
      () =>
        deps.listenBrainz.getCfRecommendations(
          username,
          limit * RECOMMENDATION_OVERFETCH,
        ),
    );
    if (!recommendations.ok) {
      return err(combineMisses(recommendations.error, recommendations.error));
    }
    if (recommendations.value.length > 0) {
      const metadata = await call("listenbrainz", "getRecommendedTracks", () =>
        deps.listenBrainz.getRecordingMetadata(
          recommendations.value.map((item) => item.mbid),
        ),
      );
      return metadata.ok
        ? ok(toRecommendedTracks(recommendations.value, metadata.value, limit))
        : err(combineMisses(metadata.error, metadata.error));
    }

    const deadline = createDeadline(FALLBACK_BUDGET_MS);
    const fallback = await recommendedFromListens(username, limit, deadline);
    deadline.cancel();
    if (!fallback.ok) {
      return fallback;
    }
    if (fallback.value.complete && fallback.value.tracks.length > 0) {
      recommendedFallbackCache.set(cacheKey, fallback.value.tracks);
    }
    return ok(fallback.value.tracks);
  };

  return {
    getSimilarTracks,
    getArtistInfo,
    getAlbumInfo,
    getSimilarArtists,
    getArtistTopTracks,
    getArtistTopAlbums,
    getTagTopTracks,
    searchTags,
    ...userMethods,
    getUserTopArtists,
    getUserTopTracks,
    getRecommendedTracks,
  };
};
