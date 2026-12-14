import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok } from "@signalform/shared";
import { createPersonalRadioRoute } from "./route.js";
import { createLmsClient } from "../../../adapters/lms-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type {
  LmsClient,
  LmsConfig,
  SearchResult,
} from "../../../adapters/lms-client/index.js";
import type {
  DiscoveryClient,
  UserLovedTrack,
  SimilarArtist,
  ArtistTopTrack,
  UserRecentTrack,
} from "../../../adapters/discovery-client/index.js";

// Mock config loading and radio state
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
    setGenreRadioContext: vi.fn(),
    incrementGenreRadioPage: vi.fn(),
  };
});

import { loadConfig } from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/service.js";
import {
  setPersonalRadioContext,
  setRadioModeEnabledState,
} from "../../radio-mode/index.js";

const defaultLmsConfig: LmsConfig = {
  host: "localhost",
  port: 9000,
  playerId: "00:00:00:00:00:00",
  timeout: 5000,
};

type MockLmsClient = LmsClient & {
  readonly search: ReturnType<typeof vi.fn<LmsClient["search"]>>;
  readonly play: ReturnType<typeof vi.fn<LmsClient["play"]>>;
  readonly addToQueue: ReturnType<typeof vi.fn<LmsClient["addToQueue"]>>;
};

type MockDiscoveryClient = DiscoveryClient & {
  readonly getUserLovedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserLovedTracks"]>
  >;
  readonly getUserTopArtists: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserTopArtists"]>
  >;
  readonly getUserRecentTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserRecentTracks"]>
  >;
  readonly getSimilarArtists: ReturnType<
    typeof vi.fn<DiscoveryClient["getSimilarArtists"]>
  >;
  readonly getArtistTopTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getArtistTopTracks"]>
  >;
  readonly getUserTopTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserTopTracks"]>
  >;
  readonly getRecommendedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getRecommendedTracks"]>
  >;
};

const createMockLmsClient = (): MockLmsClient => ({
  ...createLmsClient(defaultLmsConfig),
  search: vi
    .fn<LmsClient["search"]>()
    .mockResolvedValue(ok({ tracks: [], tidalAvailable: true })),
  play: vi.fn<LmsClient["play"]>().mockResolvedValue(ok(undefined)),
  addToQueue: vi.fn<LmsClient["addToQueue"]>().mockResolvedValue(ok(undefined)),
});

const createMockDiscoveryClient = (): MockDiscoveryClient => ({
  ...createFakes().client,
  getUserLovedTracks: vi
    .fn<DiscoveryClient["getUserLovedTracks"]>()
    .mockResolvedValue(ok([])),
  getUserTopArtists: vi
    .fn<DiscoveryClient["getUserTopArtists"]>()
    .mockResolvedValue(ok([])),
  getUserTopTracks: vi
    .fn<DiscoveryClient["getUserTopTracks"]>()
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
  searchTags: vi.fn<DiscoveryClient["searchTags"]>().mockResolvedValue(ok([])),
  getRecommendedTracks: vi
    .fn<DiscoveryClient["getRecommendedTracks"]>()
    .mockResolvedValue(ok([])),
  nowPlaying: vi
    .fn<DiscoveryClient["nowPlaying"]>()
    .mockResolvedValue(ok(undefined)),
  scrobble: vi
    .fn<DiscoveryClient["scrobble"]>()
    .mockResolvedValue(ok(undefined)),
});

const parseJson = (body: string): unknown => JSON.parse(body);
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

const makeEnabledConfig = (): {
  readonly ok: true;
  readonly value: AppConfig;
} => ({
  ok: true as const,
  value: {
    lmsHost: "localhost",
    lmsPort: 9000,
    playerId: "00:00:00:00:00:00",
    fanartApiKey: "",
    language: "en" as const,
    personalRadioEnabled: true,
    listenBrainzUsername: "lb-user",
    scrobblingEnabled: false,
    personalRadioDiscovery: 50,
  },
});

const makeLovedTrack = (name: string, artist: string): UserLovedTrack => ({
  name,
  artist,
  url: `https://example.com/${artist}/${name}`,
});

const makeSimilarArtist = (name: string, match = 0.8): SimilarArtist => ({
  name,
  match,
  url: `https://example.com/music/${name}`,
});

const makeArtistTopTrack = (name: string, artist: string): ArtistTopTrack => ({
  name,
  artist,
  playcount: 1000,
  listeners: 500,
  url: `https://example.com/music/${artist}/_/${name}`,
});

const makeRecentTrack = (name: string, artist: string): UserRecentTrack => ({
  name,
  artist,
  url: `https://example.com/music/${artist}/_/${name}`,
});

const makeSearchResult = (url: string, artist: string): SearchResult => ({
  id: "1",
  title: "Track",
  artist,
  album: "Album",
  url,
  source: "local",
  type: "track",
});

describe("POST /api/personal-radio/start", () => {
  let server: FastifyInstance;
  let mockLmsClient: MockLmsClient;
  let mockDiscoveryClient: MockDiscoveryClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockLmsClient = createMockLmsClient();
    mockDiscoveryClient = createMockDiscoveryClient();
    server = Fastify({ logger: false });
    createPersonalRadioRoute(server, mockLmsClient, mockDiscoveryClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("returns 400 when personalRadioEnabled is false", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: {
        ...makeEnabledConfig().value,
        personalRadioEnabled: false,
      },
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(400);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && typeof parsed["error"] === "string").toBe(true);
  });

  it("returns 400 without a ListenBrainz username", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: {
        ...makeEnabledConfig().value,
        listenBrainzUsername: undefined,
      },
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(400);
    expect(parseJson(response.body)).toEqual({
      error: "No ListenBrainz username configured",
    });
    expect(mockDiscoveryClient.getUserLovedTracks).not.toHaveBeenCalled();
  });

  it("returns 400 when the ListenBrainz username is whitespace-only", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: { ...makeEnabledConfig().value, listenBrainzUsername: "   " },
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(400);
    expect(parseJson(response.body)).toEqual({
      error: "No ListenBrainz username configured",
    });
    expect(mockDiscoveryClient.getUserLovedTracks).not.toHaveBeenCalled();
  });

  it("uses the global ListenBrainz username for an unknown user header without profiles", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeEnabledConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(ok([]));
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([makeSimilarArtist("Portishead")]),
    );
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([makeArtistTopTrack("Roads", "Portishead")]),
    );
    mockDiscoveryClient.getUserRecentTracks.mockResolvedValue(ok([]));
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [makeSearchResult("file:///roads.flac", "Portishead")],
        tidalAvailable: true,
      }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
      headers: { "x-signalform-user": "u2" },
    });

    expect(response.statusCode).toBe(200);
    expect(mockDiscoveryClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      expect.any(Number),
    );
  });

  it("returns 404 when no listening history (empty loved and top artists)", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeEnabledConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(ok([]));
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(ok([]));

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(404);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && parsed["error"]).toBe(
      "No listening history found",
    );
  });

  it("returns 404 when LMS finds no playable tracks", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeEnabledConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(ok([]));
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([makeSimilarArtist("Portishead")]),
    );
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([makeArtistTopTrack("Roads", "Portishead")]),
    );
    mockDiscoveryClient.getUserRecentTracks.mockResolvedValue(ok([]));
    mockLmsClient.search.mockResolvedValue(
      ok({ tracks: [], tidalAvailable: true }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(404);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && parsed["error"]).toBe(
      "No playable tracks found",
    );
  });

  it("returns 200 with tracksAdded and seedArtists on success", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeEnabledConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(ok([]));
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([makeSimilarArtist("Portishead")]),
    );
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([makeArtistTopTrack("Roads", "Portishead")]),
    );
    mockDiscoveryClient.getUserRecentTracks.mockResolvedValue(ok([]));
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [makeSearchResult("file:///roads.flac", "Portishead")],
        tidalAvailable: true,
      }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && typeof parsed["tracksAdded"] === "number").toBe(
      true,
    );
    expect(isRecord(parsed) && Array.isArray(parsed["seedArtists"])).toBe(true);
    const tracksAdded = isRecord(parsed) ? parsed["tracksAdded"] : undefined;
    expect(typeof tracksAdded === "number" && tracksAdded > 0).toBe(true);
  });

  it("calls lmsClient.play with the first URL on success", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeEnabledConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(ok([]));
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([makeSimilarArtist("Portishead")]),
    );
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([makeArtistTopTrack("Roads", "Portishead")]),
    );
    mockDiscoveryClient.getUserRecentTracks.mockResolvedValue(ok([]));
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [makeSearchResult("file:///roads.flac", "Portishead")],
        tidalAvailable: true,
      }),
    );

    await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(mockLmsClient.play).toHaveBeenCalledOnce();
    expect(mockLmsClient.play).toHaveBeenCalledWith("file:///roads.flac");
  });

  it("sets radio context with username and seedArtists after successful start", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeEnabledConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(ok([]));
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([makeSimilarArtist("Portishead")]),
    );
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([makeArtistTopTrack("Roads", "Portishead")]),
    );
    mockDiscoveryClient.getUserRecentTracks.mockResolvedValue(ok([]));
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [makeSearchResult("file:///roads.flac", "Portishead")],
        tidalAvailable: true,
      }),
    );

    await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(setPersonalRadioContext).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "lb-user",
        cycle: 1,
      }),
    );
    expect(setRadioModeEnabledState).toHaveBeenCalledWith(true);
  });

  it("excludes recently played tracks from candidates", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeEnabledConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(ok([]));
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([makeSimilarArtist("Portishead")]),
    );
    // Two tracks from Portishead
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([
        makeArtistTopTrack("Roads", "Portishead"),
        makeArtistTopTrack("Glory Box", "Portishead"),
      ]),
    );
    // Roads is in recent — only Glory Box should be searched
    mockDiscoveryClient.getUserRecentTracks.mockResolvedValue(
      ok([makeRecentTrack("Roads", "Portishead")]),
    );
    let _callCount = 0;
    mockLmsClient.search.mockImplementation(async (query) => {
      _callCount++;
      if (query.toLowerCase().includes("glory box")) {
        return ok({
          tracks: [makeSearchResult("file:///glory_box.flac", "Portishead")],
          tidalAvailable: true,
        });
      }
      return ok({ tracks: [], tidalAvailable: true });
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    // Roads should not have been searched (it was recent)
    const searchedQueries = mockLmsClient.search.mock.calls.map(
      ([q]) => q as string,
    );
    const roadSearched = searchedQueries.some((q) =>
      q.toLowerCase().includes("roads"),
    );
    expect(roadSearched).toBe(false);
  });
});
