import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { err, ok, type QueueTrack } from "@signalform/shared";
import { createPersonalRadioRoute } from "./route.js";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import {
  type ArtistTopTrack,
  type DiscoveryClient,
  type SimilarArtist,
} from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";

vi.mock("../../../infrastructure/config/index.js", () => ({
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
  isConfigured: vi.fn(),
  DEFAULT_CONFIG_PATH: "/tmp/test-config.json",
}));

vi.mock("../../radio-mode/index.js", async () => {
  const actual = await vi.importActual<
    typeof import("../../radio-mode/index.js")
  >("../../radio-mode/index.js");
  return {
    ...actual,
    setPersonalRadioContext: vi.fn(),
    setRadioModeEnabledState: vi.fn(),
  };
});

import { loadConfig } from "../../../infrastructure/config/index.js";
import {
  annotateRadioQueueTracks,
  getRadioQueueState,
  recordRadioUrls,
  resetRadioRuntimeState,
  setRadioRecentArtists,
} from "../../radio-mode/shell/radio-state.js";
import type { AppConfig } from "../../../infrastructure/config/service.js";

type MockLmsClient = LmsClient & {
  readonly search: ReturnType<typeof vi.fn<LmsClient["search"]>>;
  readonly play: ReturnType<typeof vi.fn<LmsClient["play"]>>;
  readonly addToQueue: ReturnType<typeof vi.fn<LmsClient["addToQueue"]>>;
};

type MockDiscoveryClient = DiscoveryClient & {
  readonly getUserLovedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserLovedTracks"]>
  >;
  readonly getSimilarArtists: ReturnType<
    typeof vi.fn<DiscoveryClient["getSimilarArtists"]>
  >;
  readonly getArtistTopTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getArtistTopTracks"]>
  >;
  readonly getRecommendedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getRecommendedTracks"]>
  >;
};

type FixtureTrack = {
  readonly artist: string;
  readonly name: string;
  readonly artistSlug: string;
};

const config: AppConfig = {
  lmsHost: "localhost",
  lmsPort: 9000,
  playerId: "00:00:00:00:00:00",
  fanartApiKey: "",
  language: "en",
  personalRadioEnabled: true,
  listenBrainzUsername: "lb-user",
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
};

const START_SLOTS = 8;
const POOL_SLOTS = 25;

const fixtureUrl = (track: FixtureTrack): string =>
  `file:///${track.artistSlug}/${track.name}.flac`;

const artistSlugOfUrl = (url: string): string =>
  url.replace("file:///", "").split("/")[0] ?? "";

const makeTracks = (
  artist: string,
  artistSlug: string,
  count: number,
): readonly FixtureTrack[] =>
  Array.from({ length: count }, (_, index) => ({
    artist,
    artistSlug,
    name: `${artistSlug}-song-${index + 1}`,
  }));

const makeSimilarArtist = (name: string): SimilarArtist => ({
  name,
  match: 0.8,
  url: `https://example.com/music/${name}`,
});

const toTopTrack = (track: FixtureTrack): ArtistTopTrack => ({
  name: track.name,
  artist: track.artist,
  playcount: 1000,
  listeners: 500,
  url: `https://example.com/music/${track.artistSlug}/_/${track.name}`,
});

const lovedBy = (
  artists: readonly string[],
): readonly {
  readonly name: string;
  readonly artist: string;
  readonly url: string;
}[] =>
  artists.map((artist) => ({
    name: `${artist} favourite`,
    artist,
    url: `https://example.com/${artist}`,
  }));

const queueOf = (urls: readonly string[]): readonly QueueTrack[] =>
  urls.map((url, index) => ({
    id: url,
    position: index + 1,
    title: "Title reported by LMS",
    artist: "Artist reported by LMS",
    album: "Album",
    duration: 200,
    isCurrent: index === 0,
    url,
  }));

const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;

describe("POST /api/personal-radio/start artist diversity", () => {
  let server: FastifyInstance;
  let mockLmsClient: MockLmsClient;
  let mockDiscoveryClient: MockDiscoveryClient;

  const similarBySeed = (
    bySeed: Readonly<Record<string, readonly string[]>>,
  ): void => {
    mockDiscoveryClient.getSimilarArtists.mockImplementation(async (seed) =>
      ok((bySeed[seed] ?? []).map(makeSimilarArtist)),
    );
  };

  const topTracksFrom = (tracks: readonly FixtureTrack[]): void => {
    mockDiscoveryClient.getArtistTopTracks.mockImplementation(async (artist) =>
      ok(tracks.filter((t) => t.artist === artist).map(toTopTrack)),
    );
  };

  const everythingResolvable = (tracks: readonly FixtureTrack[]): void => {
    mockLmsClient.search.mockImplementation(async (query) => {
      const track = tracks.find((t) => `${t.artist} ${t.name}` === query);
      return ok({
        tracks:
          track === undefined
            ? []
            : [
                {
                  id: fixtureUrl(track),
                  title: track.name,
                  artist: track.artist,
                  album: "Album",
                  url: fixtureUrl(track),
                  source: "local" as const,
                  type: "track" as const,
                },
              ],
        tidalAvailable: true,
      });
    });
  };

  const startedUrls = (): readonly string[] => [
    ...mockLmsClient.play.mock.calls.map(([url]) => url),
    ...mockLmsClient.addToQueue.mock.calls.map(([url]) => url),
  ];

  beforeEach(async () => {
    vi.clearAllMocks();
    resetRadioRuntimeState();
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: config });
    mockLmsClient = {
      ...createLmsClient({
        host: "localhost",
        port: 9000,
        playerId: "00:00:00:00:00:00",
        timeout: 5000,
      }),
      search: vi
        .fn<LmsClient["search"]>()
        .mockResolvedValue(ok({ tracks: [], tidalAvailable: true })),
      play: vi.fn<LmsClient["play"]>().mockResolvedValue(ok(undefined)),
      addToQueue: vi
        .fn<LmsClient["addToQueue"]>()
        .mockResolvedValue(ok(undefined)),
      getQueue: vi.fn<LmsClient["getQueue"]>().mockResolvedValue(ok([])),
    };
    mockDiscoveryClient = {
      ...createFakes().client,
      getUserLovedTracks: vi
        .fn<DiscoveryClient["getUserLovedTracks"]>()
        .mockResolvedValue(ok([])),
      getUserTopArtists: vi
        .fn<DiscoveryClient["getUserTopArtists"]>()
        .mockResolvedValue(ok([])),
      getUserRecentTracks: vi
        .fn<DiscoveryClient["getUserRecentTracks"]>()
        .mockResolvedValue(ok([])),
      getSimilarArtists: vi
        .fn<DiscoveryClient["getSimilarArtists"]>()
        .mockResolvedValue(ok([])),
      getArtistTopTracks: vi
        .fn<DiscoveryClient["getArtistTopTracks"]>()
        .mockResolvedValue(ok([])),
      getRecommendedTracks: vi
        .fn<DiscoveryClient["getRecommendedTracks"]>()
        .mockResolvedValue(ok([])),
    };
    server = Fastify({ logger: false });
    createPersonalRadioRoute(server, mockLmsClient, mockDiscoveryClient);
    await server.ready();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetRadioRuntimeState();
    void server.close();
  });

  it("fetches top tracks only once for an artist similar to two seeds", async () => {
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok(lovedBy(["Radiohead", "Massive Attack"])),
    );
    similarBySeed({
      Radiohead: ["Tricky", "Portishead"],
      "Massive Attack": ["portishead", "Air"],
    });
    const tracks = [
      ...makeTracks("Portishead", "portishead", 2),
      ...makeTracks("Tricky", "tricky", 2),
      ...makeTracks("Air", "air", 2),
    ];
    topTracksFrom(tracks);
    everythingResolvable(tracks);

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    const requestedArtists = mockDiscoveryClient.getArtistTopTracks.mock.calls
      .map(([artist]) => artist.toLowerCase())
      .sort();
    expect(requestedArtists).toEqual(["air", "portishead", "tricky"]);
  });

  it("starts with at most one track per artist when more artists than slots are resolvable", async () => {
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok(lovedBy(["Seed One", "Seed Two", "Seed Three"])),
    );
    similarBySeed({
      "Seed One": ["Comfort A", "Comfort B", "Comfort C"],
      "Seed Two": ["Comfort D", "Comfort E", "Comfort F"],
      "Seed Three": ["Comfort G", "Comfort H", "Comfort I"],
    });
    const comfortTracks = ["a", "b", "c", "d", "e", "f", "g", "h", "i"].flatMap(
      (letter) =>
        makeTracks(`Comfort ${letter.toUpperCase()}`, `comfort-${letter}`, 3),
    );
    // Two spellings per artist: uncapped, these eight fill every slot with four artists.
    const recommendedTracks: readonly FixtureTrack[] = [
      { artist: "Björk", artistSlug: "bjork", name: "Joga" },
      { artist: "Bjork", artistSlug: "bjork", name: "Hyperballad" },
      { artist: "Sigur Rós", artistSlug: "sigur-ros", name: "Hoppipolla" },
      { artist: "Sigur Ros", artistSlug: "sigur-ros", name: "Glosoli" },
      { artist: "Röyksopp", artistSlug: "royksopp", name: "Eple" },
      { artist: "Royksopp", artistSlug: "royksopp", name: "Poor Leno" },
      { artist: "Mötley Crüe", artistSlug: "motley-crue", name: "Kickstart" },
      { artist: "Motley Crue", artistSlug: "motley-crue", name: "Dr Feelgood" },
    ];
    topTracksFrom(comfortTracks);
    mockDiscoveryClient.getRecommendedTracks.mockResolvedValue(
      ok(
        recommendedTracks.map((t) => ({
          name: t.name,
          artist: t.artist,
          url: `https://musicbrainz.org/recording/${t.name}`,
        })),
      ),
    );
    everythingResolvable([...comfortTracks, ...recommendedTracks]);

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ tracksAdded: START_SLOTS });
    const artistSlugs = startedUrls().map(artistSlugOfUrl);
    expect(artistSlugs).toHaveLength(START_SLOTS);
    expect(new Set(artistSlugs).size).toBe(START_SLOTS);
    expect([...artistSlugs.slice(0, 4)].sort()).toEqual([
      "bjork",
      "motley-crue",
      "royksopp",
      "sigur-ros",
    ]);
    expect(
      artistSlugs.slice(4).every((slug) => slug.startsWith("comfort-")),
    ).toBe(true);
  });

  it("starts with fewer tracks when fewer artists than slots are resolvable", async () => {
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok(lovedBy(["Radiohead"])),
    );
    similarBySeed({ Radiohead: ["Portishead", "Tricky", "Air"] });
    const tracks = [
      ...makeTracks("Portishead", "portishead", 4),
      ...makeTracks("Tricky", "tricky", 4),
      ...makeTracks("Air", "air", 4),
    ];
    topTracksFrom(tracks);
    everythingResolvable(tracks);

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ tracksAdded: 3 });
    expect([...startedUrls().map(artistSlugOfUrl)].sort()).toEqual([
      "air",
      "portishead",
      "tricky",
    ]);
    expect(mockLmsClient.search).toHaveBeenCalledTimes(3);
  });

  describe("with one artist flooding a pool", () => {
    const loneTrack: FixtureTrack = {
      artist: "Lone",
      artistSlug: "lone",
      name: "lone-song-1",
    };
    // Math.random() === 0 makes the shuffle rotate the pool by one, which
    // sends the first track — Lone's only one — behind all of Hog's.
    const floodedPool = [
      loneTrack,
      ...makeTracks("Hog", "hog", POOL_SLOTS + 5),
    ];

    const start = async (): Promise<number> => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
        ok(lovedBy(["Radiohead"])),
      );
      everythingResolvable(floodedPool);
      const response = await server.inject({
        method: "POST",
        url: "/api/personal-radio/start",
      });
      return response.statusCode;
    };

    it("still searches and starts the other artist's only comfort track", async () => {
      similarBySeed({ Radiohead: ["Lone", "Hog"] });
      topTracksFrom(floodedPool);

      expect(await start()).toBe(200);

      expect(mockLmsClient.search).toHaveBeenCalledWith("Lone lone-song-1");
      expect(startedUrls()).toContain(fixtureUrl(loneTrack));
      expect([...startedUrls().map(artistSlugOfUrl)].sort()).toEqual([
        "hog",
        "lone",
      ]);
    });

    it("still searches and starts the other artist's only recommended track", async () => {
      mockDiscoveryClient.getRecommendedTracks.mockResolvedValue(
        ok(
          floodedPool.map((t) => ({
            name: t.name,
            artist: t.artist,
            url: `https://musicbrainz.org/recording/${t.name}`,
          })),
        ),
      );

      expect(await start()).toBe(200);

      expect(mockLmsClient.search).toHaveBeenCalledWith("Lone lone-song-1");
      expect(startedUrls()).toContain(fixtureUrl(loneTrack));
      expect([...startedUrls().map(artistSlugOfUrl)].sort()).toEqual([
        "hog",
        "lone",
      ]);
    });
  });

  it("marks the started tracks as radio and seeds the recent artists with the started artists", async () => {
    recordRadioUrls(["file:///stale/old.flac"]);
    setRadioRecentArtists(["Fleetwood Mac"]);
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok(lovedBy(["Radiohead"])),
    );
    similarBySeed({ Radiohead: ["Portishead", "Tricky", "Air"] });
    const tracks = [
      ...makeTracks("Portishead", "portishead", 2),
      ...makeTracks("Tricky", "tricky", 2),
      ...makeTracks("Air", "air", 2),
    ];
    topTracksFrom(tracks);
    everythingResolvable(tracks);

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    const [firstUrl, ...restUrls] = startedUrls();
    expect(restUrls).toHaveLength(2);
    const queueUrls = [
      firstUrl!,
      "file:///stale/old.flac",
      ...restUrls,
      "file:///manual/added.flac",
    ];
    const projection = annotateRadioQueueTracks(
      queueUrls.map((url, index) => ({
        id: url,
        position: index + 1,
        title: "Title reported by LMS",
        artist: "Artist reported by LMS",
        album: "Album",
        duration: 200,
        isCurrent: index === 0,
        url,
      })),
    );
    expect(
      Object.fromEntries(projection.tracks.map((t) => [t.id, t.addedBy])),
    ).toEqual({
      [firstUrl!]: "radio",
      "file:///stale/old.flac": "user",
      [restUrls[0]!]: "radio",
      [restUrls[1]!]: "radio",
      "file:///manual/added.flac": "user",
    });
    expect([...getRadioQueueState().recentArtists].sort()).toEqual([
      "Air",
      "Portishead",
      "Tricky",
    ]);
  });

  describe("when LMS fails during the start", () => {
    beforeEach(() => {
      recordRadioUrls(["file:///stale/old.flac"]);
      setRadioRecentArtists(["Fleetwood Mac"]);
      mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
        ok(lovedBy(["Radiohead"])),
      );
      similarBySeed({ Radiohead: ["Portishead", "Tricky", "Air"] });
      const tracks = [
        ...makeTracks("Portishead", "portishead", 1),
        ...makeTracks("Tricky", "tricky", 1),
        ...makeTracks("Air", "air", 1),
      ];
      topTracksFrom(tracks);
      everythingResolvable(tracks);
    });

    const start = async (): Promise<number> =>
      (
        await server.inject({
          method: "POST",
          url: "/api/personal-radio/start",
        })
      ).statusCode;

    it("restores the old marks and recent artists when LMS refuses to play (503)", async () => {
      mockLmsClient.play.mockResolvedValue(err(lmsDown));

      expect(await start()).toBe(503);

      expect(mockLmsClient.addToQueue).not.toHaveBeenCalled();
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "file:///stale/old.flac": 1,
      });
      expect(getRadioQueueState().recentArtists).toEqual(["Fleetwood Mac"]);
    });

    it("stops at a start URL that LMS refused to add, forgets it and reports only the tracks it started", async () => {
      mockLmsClient.addToQueue
        .mockResolvedValueOnce(ok(undefined))
        .mockResolvedValueOnce(err(lmsDown))
        .mockResolvedValue(ok(undefined));
      vi.mocked(mockLmsClient.getQueue).mockImplementation(async () => {
        const [playedUrl, addedUrl] = startedUrls();
        return ok(queueOf([playedUrl!, addedUrl!]));
      });

      const response = await server.inject({
        method: "POST",
        url: "/api/personal-radio/start",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ tracksAdded: 2 });
      expect(mockLmsClient.addToQueue).toHaveBeenCalledTimes(2);
      const [playedUrl, addedUrl, refusedUrl] = startedUrls();
      const projection = annotateRadioQueueTracks(
        queueOf([refusedUrl!, playedUrl!, addedUrl!]),
      );
      expect(
        Object.fromEntries(projection.tracks.map((t) => [t.id, t.addedBy])),
      ).toEqual({
        [refusedUrl!]: "user",
        [playedUrl!]: "radio",
        [addedUrl!]: "radio",
      });
    });
  });
});
