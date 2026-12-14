import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok, err } from "@signalform/shared";
import { createPersonalRadioRoute } from "./route.js";
import {
  createLmsClient,
  type LmsClient,
  type SearchResult,
} from "../../../adapters/lms-client/index.js";
import {
  type DiscoveryClient,
  type RecommendedTrack,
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
import type { AppConfig } from "../../../infrastructure/config/service.js";
import { setPersonalRadioContext } from "../../radio-mode/index.js";

type MockLmsClient = LmsClient & {
  readonly search: ReturnType<typeof vi.fn<LmsClient["search"]>>;
  readonly play: ReturnType<typeof vi.fn<LmsClient["play"]>>;
};

type MockDiscoveryClient = DiscoveryClient & {
  readonly getUserLovedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserLovedTracks"]>
  >;
  readonly getUserTopArtists: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserTopArtists"]>
  >;
  readonly getUserTopTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserTopTracks"]>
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
  readonly getRecommendedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getRecommendedTracks"]>
  >;
};

const createMockLmsClient = (): MockLmsClient => ({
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
  addToQueue: vi.fn<LmsClient["addToQueue"]>().mockResolvedValue(ok(undefined)),
});

const createMockDiscoveryClient = (): MockDiscoveryClient => ({
  ...createFakes().client,
  getUserLovedTracks: vi
    .fn<DiscoveryClient["getUserLovedTracks"]>()
    .mockResolvedValue(
      ok([
        { name: "Creep", artist: "Radiohead", url: "https://example.com/c" },
      ]),
    ),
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
    .mockResolvedValue(
      ok([{ name: "Portishead", match: 0.8, url: "https://example.com/p" }]),
    ),
  getArtistTopTracks: vi
    .fn<DiscoveryClient["getArtistTopTracks"]>()
    .mockResolvedValue(
      ok([
        {
          name: "Roads",
          artist: "Portishead",
          playcount: 1000,
          listeners: 500,
          url: "https://example.com/r",
        },
      ]),
    ),
  getRecommendedTracks: vi
    .fn<DiscoveryClient["getRecommendedTracks"]>()
    .mockResolvedValue(ok([])),
});

const makeConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  lmsHost: "localhost",
  lmsPort: 9000,
  playerId: "00:00:00:00:00:00",
  fanartApiKey: "",
  language: "en",
  personalRadioEnabled: true,
  listenBrainzUsername: "lb-user",
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
  ...overrides,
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

const recommended: RecommendedTrack = {
  name: "Go",
  artist: "Moby",
  url: "https://musicbrainz.org/recording/go",
};

describe("POST /api/personal-radio/start recommendations", () => {
  let server: FastifyInstance;
  let mockLmsClient: MockLmsClient;
  let mockDiscoveryClient: MockDiscoveryClient;

  const searchOnlyMatches = (
    needle: string,
    url: string,
    artist: string,
  ): void => {
    mockLmsClient.search.mockImplementation(async (query) =>
      query.toLowerCase().includes(needle)
        ? ok({ tracks: [makeSearchResult(url, artist)], tidalAvailable: true })
        : ok({ tracks: [], tidalAvailable: true }),
    );
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });
    mockLmsClient = createMockLmsClient();
    mockDiscoveryClient = createMockDiscoveryClient();
    server = Fastify({ logger: false });
    createPersonalRadioRoute(server, mockLmsClient, mockDiscoveryClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("plays recommended tracks from the discovery pool without any user top-track lookups", async () => {
    mockDiscoveryClient.getRecommendedTracks.mockResolvedValue(
      ok([recommended]),
    );
    searchOnlyMatches("moby", "file:///go.flac", "Moby");

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(mockLmsClient.play).toHaveBeenCalledWith("file:///go.flac");
    expect(mockDiscoveryClient.getUserTopTracks).not.toHaveBeenCalled();
    expect(setPersonalRadioContext).toHaveBeenCalledWith({
      username: "lb-user",
      seedArtists: expect.any(Array),
      cycle: 1,
    });
  });

  it("calls getRecommendedTracks with the username and limit", async () => {
    searchOnlyMatches("roads", "file:///roads.flac", "Portishead");

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(mockDiscoveryClient.getRecommendedTracks).toHaveBeenCalledWith(
      "lb-user",
      15,
    );
    expect(mockDiscoveryClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      30,
    );
  });

  it("drops recommended tracks that were played recently", async () => {
    mockDiscoveryClient.getRecommendedTracks.mockResolvedValue(
      ok([recommended]),
    );
    mockDiscoveryClient.getUserRecentTracks.mockResolvedValue(
      ok([{ name: "Go", artist: "Moby", url: "https://example.com/g" }]),
    );
    searchOnlyMatches("moby", "file:///go.flac", "Moby");

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(404);
    expect(mockLmsClient.play).not.toHaveBeenCalled();
  });

  it("falls back to the comfort pool when getRecommendedTracks fails", async () => {
    mockDiscoveryClient.getRecommendedTracks.mockResolvedValue(
      err({ type: "NetworkError" as const, message: "Connection refused" }),
    );
    searchOnlyMatches("roads", "file:///roads.flac", "Portishead");

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(mockLmsClient.play).toHaveBeenCalledWith("file:///roads.flac");
  });

  it("returns 503 when every listening-history source fails", async () => {
    const upstream = err({
      type: "NetworkError" as const,
      message: "ListenBrainz unreachable",
    });
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(upstream);
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(upstream);

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: "Listening history unavailable",
    });
    expect(mockDiscoveryClient.getSimilarArtists).not.toHaveBeenCalled();
    expect(mockLmsClient.play).not.toHaveBeenCalled();
  });

  it("still starts when only some listening-history sources fail", async () => {
    mockDiscoveryClient.getUserTopArtists.mockResolvedValue(
      err({ type: "NetworkError" as const, message: "down" }),
    );
    searchOnlyMatches("roads", "file:///roads.flac", "Portishead");

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
  });
});
