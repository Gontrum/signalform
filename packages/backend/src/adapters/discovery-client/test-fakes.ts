import { vi, type Mock } from "vitest";
import { ok, err, type Result } from "@signalform/shared";
import type { DeezerClient } from "../deezer-client/index.js";
import type { DiscogsClient, DiscogsError } from "../discogs-client/index.js";
import type { HttpSourceError } from "../http-source.js";
import type { ListenBrainzClient } from "../listenbrainz-client/index.js";
import type { MusicBrainzClient } from "../musicbrainz-client/index.js";
import type { WikimediaClient } from "../wikimedia-client/index.js";
import { createDiscoveryClient } from "./client.js";
import type {
  DiscoveryClient,
  DiscoveryClientDeps,
  ListenBrainzCredentials,
} from "./types.js";

export const networkError: HttpSourceError = {
  type: "NetworkError",
  message: "socket hang up",
};

export const failWith =
  (error: HttpSourceError) => (): Promise<Result<never, HttpSourceError>> =>
    Promise.resolve(err(error));

type Mocked<T> = {
  readonly [K in keyof T]: Mock<
    T[K] &
      ((
        ...args: Parameters<
          Extract<T[K], (...args: readonly never[]) => unknown>
        >
      ) => ReturnType<Extract<T[K], (...args: readonly never[]) => unknown>>)
  >;
};

type MockDiscogsClient = {
  readonly searchReleases: ReturnType<
    typeof vi.fn<DiscogsClient["searchReleases"]>
  >;
  readonly getArtistProfile: ReturnType<
    typeof vi.fn<DiscogsClient["getArtistProfile"]>
  >;
  readonly getMaster: ReturnType<typeof vi.fn<DiscogsClient["getMaster"]>>;
  readonly searchArtists: ReturnType<
    typeof vi.fn<DiscogsClient["searchArtists"]>
  >;
  readonly searchMasters: ReturnType<
    typeof vi.fn<DiscogsClient["searchMasters"]>
  >;
};

export type Fakes = {
  readonly deezer: Mocked<DeezerClient>;
  readonly discogs: MockDiscogsClient;
  readonly musicBrainz: Mocked<MusicBrainzClient>;
  readonly listenBrainz: Mocked<ListenBrainzClient>;
  readonly wikimedia: Mocked<WikimediaClient>;
  readonly onSourceError: Mock<
    NonNullable<DiscoveryClientDeps["onSourceError"]>
  >;
  readonly onCacheError: Mock<NonNullable<DiscoveryClientDeps["onCacheError"]>>;
  readonly client: DiscoveryClient;
};

export const RADIOHEAD_MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";

export const LB_USERNAME = "lb-user";
export const LB_TOKEN = "lb-secret-token-0123";

const discogsNotConfigured: DiscogsError = {
  type: "NotConfigured",
  message: "Discogs token not configured",
};

export const createNotConfiguredDiscogs = (): MockDiscogsClient => {
  const fail = (): Promise<Result<never, DiscogsError>> =>
    Promise.resolve(err(discogsNotConfigured));
  return {
    searchReleases: vi.fn<DiscogsClient["searchReleases"]>(fail),
    getArtistProfile: vi.fn<DiscogsClient["getArtistProfile"]>(fail),
    getMaster: vi.fn<DiscogsClient["getMaster"]>(fail),
    searchArtists: vi.fn<DiscogsClient["searchArtists"]>(fail),
    searchMasters: vi.fn<DiscogsClient["searchMasters"]>(fail),
  };
};

export const createFakes = (
  credentials: ListenBrainzCredentials = {
    username: LB_USERNAME,
    token: LB_TOKEN,
  },
  options: {
    readonly cacheFilePath?: string;
    readonly discogs?: MockDiscogsClient;
  } = {},
): Fakes => {
  const deezer = {
    searchArtists: vi.fn<DeezerClient["searchArtists"]>(async () =>
      ok([
        {
          id: 399,
          name: "Radiohead",
          link: "https://www.deezer.com/artist/399",
        },
      ]),
    ),
    getArtistTopTracks: vi.fn<DeezerClient["getArtistTopTracks"]>(async () =>
      ok([]),
    ),
    getRelatedArtists: vi.fn<DeezerClient["getRelatedArtists"]>(async () =>
      ok([]),
    ),
    getArtistRadio: vi.fn<DeezerClient["getArtistRadio"]>(async () => ok([])),
    getArtistAlbums: vi.fn<DeezerClient["getArtistAlbums"]>(async () => ok([])),
    searchPlaylists: vi.fn<DeezerClient["searchPlaylists"]>(async () => ok([])),
    getPlaylistTracks: vi.fn<DeezerClient["getPlaylistTracks"]>(async () =>
      ok([]),
    ),
  };
  const discogs = options.discogs ?? {
    searchReleases: vi.fn<DiscogsClient["searchReleases"]>(async () =>
      ok({ results: [], totalItems: 0 }),
    ),
    getArtistProfile: vi.fn<DiscogsClient["getArtistProfile"]>(async () =>
      ok({ name: "Radiohead" }),
    ),
    getMaster: vi.fn<DiscogsClient["getMaster"]>(async () =>
      ok({ title: "OK Computer", genres: [], styles: [] }),
    ),
    searchArtists: vi.fn<DiscogsClient["searchArtists"]>(async () => ok([])),
    searchMasters: vi.fn<DiscogsClient["searchMasters"]>(async () => ok([])),
  };
  const musicBrainz = {
    getGenreNames: vi.fn<MusicBrainzClient["getGenreNames"]>(async () =>
      ok([]),
    ),
    searchArtist: vi.fn<MusicBrainzClient["searchArtist"]>(async () =>
      ok([{ mbid: RADIOHEAD_MBID, name: "Radiohead", score: 100 }]),
    ),
    searchRecording: vi.fn<MusicBrainzClient["searchRecording"]>(async () =>
      ok([]),
    ),
    searchReleaseGroup: vi.fn<MusicBrainzClient["searchReleaseGroup"]>(
      async () => ok([]),
    ),
    getArtistDetails: vi.fn<MusicBrainzClient["getArtistDetails"]>(async () =>
      ok({
        mbid: RADIOHEAD_MBID,
        name: "Radiohead",
        wikidataId: "Q44190",
        genres: [],
      }),
    ),
    getReleaseGroupDetails: vi.fn<MusicBrainzClient["getReleaseGroupDetails"]>(
      async () =>
        ok({
          mbid: "b1392450-e666-3926-a536-22c65f834433",
          name: "OK Computer",
          genres: [],
        }),
    ),
  };
  const listenBrainz = {
    getArtistMetadata: vi.fn<ListenBrainzClient["getArtistMetadata"]>(
      async () => ok({ name: "Radiohead", tags: [] }),
    ),
    getSimilarArtists: vi.fn<ListenBrainzClient["getSimilarArtists"]>(
      async () => ok([]),
    ),
    getSimilarRecordings: vi.fn<ListenBrainzClient["getSimilarRecordings"]>(
      async () => ok([]),
    ),
    getTopRecordingsForArtist: vi.fn<
      ListenBrainzClient["getTopRecordingsForArtist"]
    >(async () => ok([])),
    getTopReleaseGroupsForArtist: vi.fn<
      ListenBrainzClient["getTopReleaseGroupsForArtist"]
    >(async () => ok([])),
    getTagRadioRecordings: vi.fn<ListenBrainzClient["getTagRadioRecordings"]>(
      async () => ok([]),
    ),
    getRecordingMetadata: vi.fn<ListenBrainzClient["getRecordingMetadata"]>(
      async () => ok(new Map()),
    ),
    getUserTopArtists: vi.fn<ListenBrainzClient["getUserTopArtists"]>(
      async () => ok([]),
    ),
    getUserTopRecordings: vi.fn<ListenBrainzClient["getUserTopRecordings"]>(
      async () => ok([]),
    ),
    getUserListens: vi.fn<ListenBrainzClient["getUserListens"]>(async () =>
      ok([]),
    ),
    getUserLovedFeedback: vi.fn<ListenBrainzClient["getUserLovedFeedback"]>(
      async () => ok([]),
    ),
    getCfRecommendations: vi.fn<ListenBrainzClient["getCfRecommendations"]>(
      async () => ok([]),
    ),
    lookupRecordingMbid: vi.fn<ListenBrainzClient["lookupRecordingMbid"]>(
      async () => ok(undefined),
    ),
    submitListen: vi.fn<ListenBrainzClient["submitListen"]>(async () =>
      ok(undefined),
    ),
    submitRecordingFeedback: vi.fn<
      ListenBrainzClient["submitRecordingFeedback"]
    >(async () => ok(undefined)),
  };
  const wikimedia = {
    getSitelinks: vi.fn<WikimediaClient["getSitelinks"]>(async () => ok({})),
    getIntroExtract: vi.fn<WikimediaClient["getIntroExtract"]>(async () =>
      err({ type: "NotFoundError", message: "no article" }),
    ),
  };
  const onSourceError =
    vi.fn<NonNullable<DiscoveryClientDeps["onSourceError"]>>();
  const onCacheError =
    vi.fn<NonNullable<DiscoveryClientDeps["onCacheError"]>>();
  const client = createDiscoveryClient({
    deezer,
    discogs,
    musicBrainz,
    listenBrainz,
    wikimedia,
    getListenBrainzCredentials: () => credentials,
    ...(options.cacheFilePath !== undefined
      ? { cacheFilePath: options.cacheFilePath }
      : {}),
    onSourceError,
    onCacheError,
  });
  return {
    deezer,
    discogs,
    musicBrainz,
    listenBrainz,
    wikimedia,
    onSourceError,
    onCacheError,
    client,
  };
};
