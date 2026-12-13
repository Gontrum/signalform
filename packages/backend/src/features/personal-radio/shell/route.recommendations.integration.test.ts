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
  createLastFmClient,
  type LastFmClient,
  type RecommendedTrack,
} from "../../../adapters/lastfm-client/index.js";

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

type MockLastFmClient = LastFmClient & {
  readonly getUserLovedTracks: ReturnType<
    typeof vi.fn<LastFmClient["getUserLovedTracks"]>
  >;
  readonly getUserTopArtists: ReturnType<
    typeof vi.fn<LastFmClient["getUserTopArtists"]>
  >;
  readonly getUserTopTracks: ReturnType<
    typeof vi.fn<LastFmClient["getUserTopTracks"]>
  >;
  readonly getUserRecentTracks: ReturnType<
    typeof vi.fn<LastFmClient["getUserRecentTracks"]>
  >;
  readonly getUserNeighbours: ReturnType<
    typeof vi.fn<LastFmClient["getUserNeighbours"]>
  >;
  readonly getSimilarArtists: ReturnType<
    typeof vi.fn<LastFmClient["getSimilarArtists"]>
  >;
  readonly getArtistTopTracks: ReturnType<
    typeof vi.fn<LastFmClient["getArtistTopTracks"]>
  >;
  readonly getRecommendedTracks: ReturnType<
    typeof vi.fn<LastFmClient["getRecommendedTracks"]>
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

const createMockLastFmClient = (): MockLastFmClient => ({
  ...createLastFmClient({
    apiKey: "test-key",
    timeout: 5000,
    baseUrl: "https://ws.audioscrobbler.com/2.0/",
    language: "en",
  }),
  getUserLovedTracks: vi
    .fn<LastFmClient["getUserLovedTracks"]>()
    .mockResolvedValue(
      ok([{ name: "Creep", artist: "Radiohead", url: "https://last.fm/c" }]),
    ),
  getUserTopArtists: vi
    .fn<LastFmClient["getUserTopArtists"]>()
    .mockResolvedValue(ok([])),
  getUserTopTracks: vi
    .fn<LastFmClient["getUserTopTracks"]>()
    .mockResolvedValue(ok([])),
  getUserRecentTracks: vi
    .fn<LastFmClient["getUserRecentTracks"]>()
    .mockResolvedValue(ok([])),
  getUserNeighbours: vi
    .fn<LastFmClient["getUserNeighbours"]>()
    .mockResolvedValue(ok([])),
  getSimilarArtists: vi
    .fn<LastFmClient["getSimilarArtists"]>()
    .mockResolvedValue(
      ok([{ name: "Portishead", match: 0.8, url: "https://last.fm/p" }]),
    ),
  getArtistTopTracks: vi
    .fn<LastFmClient["getArtistTopTracks"]>()
    .mockResolvedValue(
      ok([
        {
          name: "Roads",
          artist: "Portishead",
          playcount: 1000,
          listeners: 500,
          url: "https://last.fm/r",
        },
      ]),
    ),
  getRecommendedTracks: vi
    .fn<LastFmClient["getRecommendedTracks"]>()
    .mockResolvedValue(ok([])),
});

const makeConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  lmsHost: "localhost",
  lmsPort: 9000,
  playerId: "00:00:00:00:00:00",
  lastFmApiKey: "key",
  fanartApiKey: "",
  language: "en",
  personalRadioEnabled: true,
  users: [{ id: "u1", name: "Tester" }],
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
  let mockLastFmClient: MockLastFmClient;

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
    mockLastFmClient = createMockLastFmClient();
    server = Fastify({ logger: false });
    createPersonalRadioRoute(server, mockLmsClient, mockLastFmClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("plays recommended tracks from the discovery pool without any neighbour lookups", async () => {
    mockLastFmClient.getRecommendedTracks.mockResolvedValue(ok([recommended]));
    searchOnlyMatches("moby", "file:///go.flac", "Moby");

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(mockLmsClient.play).toHaveBeenCalledWith("file:///go.flac");
    expect(mockLastFmClient.getUserNeighbours).not.toHaveBeenCalled();
    expect(mockLastFmClient.getUserTopTracks).not.toHaveBeenCalled();
    expect(setPersonalRadioContext).toHaveBeenCalledWith(
      expect.objectContaining({ neighbours: [] }),
    );
  });

  it("calls getRecommendedTracks even without a Last.fm session", async () => {
    searchOnlyMatches("roads", "file:///roads.flac", "Portishead");

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(mockLastFmClient.getRecommendedTracks).toHaveBeenCalledWith(
      "",
      "",
      15,
    );
    expect(mockLastFmClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      30,
    );
  });

  it("passes a configured Last.fm session through to getRecommendedTracks", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: makeConfig({
        users: [{ id: "u1", name: "Tester", lastFmSessionKey: "session-abc" }],
        lastFmSharedSecret: "secret-xyz",
      }),
    });
    searchOnlyMatches("roads", "file:///roads.flac", "Portishead");

    await server.inject({ method: "POST", url: "/api/personal-radio/start" });

    expect(mockLastFmClient.getRecommendedTracks).toHaveBeenCalledWith(
      "session-abc",
      "secret-xyz",
      15,
    );
  });

  it("drops recommended tracks that were played recently", async () => {
    mockLastFmClient.getRecommendedTracks.mockResolvedValue(ok([recommended]));
    mockLastFmClient.getUserRecentTracks.mockResolvedValue(
      ok([{ name: "Go", artist: "Moby", url: "https://last.fm/g" }]),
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
    mockLastFmClient.getRecommendedTracks.mockResolvedValue(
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
    mockLastFmClient.getUserLovedTracks.mockResolvedValue(upstream);
    mockLastFmClient.getUserTopArtists.mockResolvedValue(upstream);

    const response = await server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: "Listening history unavailable",
    });
    expect(mockLastFmClient.getSimilarArtists).not.toHaveBeenCalled();
    expect(mockLmsClient.play).not.toHaveBeenCalled();
  });

  it("still starts when only some listening-history sources fail", async () => {
    mockLastFmClient.getUserTopArtists.mockResolvedValue(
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
