import { ok, err, type Result } from "@signalform/shared";
import type { Language } from "../../infrastructure/config/index.js";
import type { DeezerArtist } from "../deezer-client/index.js";
import type { HttpSourceError } from "../http-source.js";
import type {
  ArtistTopAlbum,
  ArtistTopTrack,
  LastFmError,
  SimilarArtist,
  SimilarTrack,
  TagTopTrack,
} from "../lastfm-client/index.js";
import {
  pickReleaseGroup,
  pickSitelink,
  toAlbumInfo,
  toArtistInfo,
} from "./core/info.js";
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
import { createListenBrainzUserMethods } from "./listenbrainz-user.js";
import { createSourceBreaker, type SourceBreaker } from "./source-breaker.js";
import type {
  DiscoveryClient,
  DiscoveryClientDeps,
  DiscoveryMethod,
  DiscoverySource,
} from "./types.js";

const DEFAULT_LIMIT = 50;
const DEFAULT_TAG_SEARCH_LIMIT = 10;
const DEEZER_SEARCH_LIMIT = 10;
const DEEZER_ALBUM_FETCH_LIMIT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_OPTIONS = {
  maxEntries: 2000,
  positiveTtlMs: 7 * DAY_MS,
  negativeTtlMs: DAY_MS,
};
const GENRE_LIST_TTL_MS = 7 * DAY_MS;
const GENRE_LIST_KEY = "all";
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
    wikimedia: createSourceBreaker(breakerConfig),
  };
  const mbArtistCache = createResolutionCache<string>(CACHE_OPTIONS);
  const mbRecordingCache = createResolutionCache<string>(CACHE_OPTIONS);
  const deezerArtistCache = createResolutionCache<DeezerArtist>(CACHE_OPTIONS);
  const deezerTagPlaylistCache = createResolutionCache<number>(CACHE_OPTIONS);
  const genreListCache = createResolutionCache<readonly string[]>({
    maxEntries: 1,
    positiveTtlMs: GENRE_LIST_TTL_MS,
    negativeTtlMs: 0,
  });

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
    // Callers treat an empty list as "unknown tag", as last.fm reported it.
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
    if (!mbid.ok) {
      return err(combineMisses(mbid.error, mbid.error));
    }
    const details = await call("musicbrainz", method, () =>
      deps.musicBrainz.getArtistDetails(mbid.value),
    );
    if (!details.ok) {
      return err(combineMisses(details.error, details.error));
    }
    const extract = await fetchExtract(
      details.value.wikidataId,
      language,
      method,
    );
    return ok(
      toArtistInfo({
        name: details.value.name,
        mbid: details.value.mbid,
        genres: details.value.genres,
        extract,
      }),
    );
  };

  const getAlbumInfo: DiscoveryClient["getAlbumInfo"] = async (
    artist,
    album,
    language = "en",
  ) => {
    const method = "getAlbumInfo";
    const groups = await call("musicbrainz", method, () =>
      deps.musicBrainz.searchReleaseGroup(artist, album),
    );
    if (!groups.ok) {
      return err(combineMisses(groups.error, groups.error));
    }
    const group = pickReleaseGroup(artist, album, groups.value);
    if (group === undefined) {
      return err(combineMisses(NONE, NONE));
    }
    const details = await call("musicbrainz", method, () =>
      deps.musicBrainz.getReleaseGroupDetails(group.mbid),
    );
    if (!details.ok) {
      return err(combineMisses(details.error, details.error));
    }
    const extract = await fetchExtract(
      details.value.wikidataId,
      language,
      method,
    );
    return ok(
      toAlbumInfo({
        name: details.value.name,
        mbid: details.value.mbid,
        genres: details.value.genres,
        extract,
      }),
    );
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
    ...createListenBrainzUserMethods({
      listenBrainz: deps.listenBrainz,
      getCredentials: deps.getListenBrainzCredentials,
      call,
    }),
  };
};
