import { vi, type Mock } from "vitest";
import { ok, err, type Result } from "@signalform/shared";
import type { DeezerClient } from "../deezer-client/index.js";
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
    T[K] & ((...args: readonly never[]) => unknown)
  >;
};

export type Fakes = {
  readonly deezer: Mocked<DeezerClient>;
  readonly musicBrainz: Mocked<MusicBrainzClient>;
  readonly listenBrainz: Mocked<ListenBrainzClient>;
  readonly wikimedia: Mocked<WikimediaClient>;
  readonly onSourceError: Mock<
    NonNullable<DiscoveryClientDeps["onSourceError"]>
  >;
  readonly client: DiscoveryClient;
};

export const RADIOHEAD_MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";

export const LB_USERNAME = "lb-user";
export const LB_TOKEN = "lb-secret-token-0123";

export const createFakes = (
  credentials: ListenBrainzCredentials = {
    username: LB_USERNAME,
    token: LB_TOKEN,
  },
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
      ok({ mbid: RADIOHEAD_MBID, name: "Radiohead", genres: [] }),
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
  const client = createDiscoveryClient({
    deezer,
    musicBrainz,
    listenBrainz,
    wikimedia,
    getListenBrainzCredentials: () => credentials,
    onSourceError,
  });
  return {
    deezer,
    musicBrainz,
    listenBrainz,
    wikimedia,
    onSourceError,
    client,
  };
};
