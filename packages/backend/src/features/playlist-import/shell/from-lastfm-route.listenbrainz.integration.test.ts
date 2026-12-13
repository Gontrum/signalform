import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok } from "@signalform/shared";
import { createLastFmPlaylistRoute } from "./from-lastfm-route.js";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import {
  createLastFmClient,
  type LastFmClient,
} from "../../../adapters/lastfm-client/index.js";

vi.mock("../../../infrastructure/config/index.js", () => ({
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
  isConfigured: vi.fn(),
  DEFAULT_CONFIG_PATH: "/tmp/test-config.json",
}));

import { loadConfig } from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/service.js";

type MockLastFmClient = LastFmClient & {
  readonly getUserTopTracks: ReturnType<
    typeof vi.fn<LastFmClient["getUserTopTracks"]>
  >;
  readonly getUserLovedTracks: ReturnType<
    typeof vi.fn<LastFmClient["getUserLovedTracks"]>
  >;
  readonly getRecommendedTracks: ReturnType<
    typeof vi.fn<LastFmClient["getRecommendedTracks"]>
  >;
};

const createMockLmsClient = (): LmsClient => ({
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "00:00:00:00:00:00",
    timeout: 5000,
  }),
  search: vi
    .fn<LmsClient["search"]>()
    .mockResolvedValue(ok({ tracks: [], tidalAvailable: true })),
});

const createMockLastFmClient = (): MockLastFmClient => ({
  ...createLastFmClient({
    apiKey: "test-key",
    timeout: 5000,
    baseUrl: "https://ws.audioscrobbler.com/2.0/",
    language: "en",
  }),
  getUserTopTracks: vi
    .fn<LastFmClient["getUserTopTracks"]>()
    .mockResolvedValue(ok([])),
  getUserLovedTracks: vi
    .fn<LastFmClient["getUserLovedTracks"]>()
    .mockResolvedValue(ok([])),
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
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
  listenBrainzUsername: "lb-user",
  ...overrides,
});

describe("POST /api/playlists/from-lastfm ListenBrainz gate", () => {
  let server: FastifyInstance;
  let mockLastFmClient: MockLastFmClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockLastFmClient = createMockLastFmClient();
    server = Fastify({ logger: false });
    createLastFmPlaylistRoute(server, createMockLmsClient(), mockLastFmClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("serves top-tracks with a ListenBrainz username and no Last.fm account", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-lastfm",
      payload: { source: "top-tracks", period: "7day", limit: 7 },
    });

    expect(response.statusCode).toBe(200);
    expect(mockLastFmClient.getUserTopTracks).toHaveBeenCalledWith(
      "lb-user",
      "7day",
      7,
    );
  });

  it("serves loved with a ListenBrainz username and no Last.fm account", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-lastfm",
      payload: { source: "loved", limit: 9 },
    });

    expect(response.statusCode).toBe(200);
    expect(mockLastFmClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      9,
    );
  });

  it("serves recommended without a Last.fm session or shared secret", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-lastfm",
      payload: { source: "recommended", limit: 11 },
    });

    expect(response.statusCode).toBe(200);
    expect(mockLastFmClient.getRecommendedTracks).toHaveBeenCalledWith(
      "",
      "",
      11,
    );
  });

  it.each(["top-tracks", "loved", "recommended"] as const)(
    "returns 400 for source %s without a ListenBrainz username even with Last.fm credentials",
    async (source) => {
      vi.mocked(loadConfig).mockReturnValue({
        ok: true,
        value: makeConfig({
          users: [
            {
              id: "u1",
              name: "Tester",
              lastFmUsername: "testuser",
              lastFmSessionKey: "sess-123",
            },
          ],
          lastFmSharedSecret: "shared-secret",
          listenBrainzUsername: undefined,
        }),
      });

      const response = await server.inject({
        method: "POST",
        url: "/api/playlists/from-lastfm",
        payload: { source },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: "No ListenBrainz username configured",
      });
      expect(mockLastFmClient.getUserTopTracks).not.toHaveBeenCalled();
      expect(mockLastFmClient.getUserLovedTracks).not.toHaveBeenCalled();
      expect(mockLastFmClient.getRecommendedTracks).not.toHaveBeenCalled();
    },
  );

  it("returns 400 when the ListenBrainz username is whitespace-only", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: makeConfig({ listenBrainzUsername: "   " }),
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-lastfm",
      payload: { source: "loved" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "No ListenBrainz username configured",
    });
    expect(mockLastFmClient.getUserLovedTracks).not.toHaveBeenCalled();
  });

  it("passes the trimmed ListenBrainz username on", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: makeConfig({ listenBrainzUsername: "  lb-user  " }),
    });
    mockLastFmClient.getUserLovedTracks.mockResolvedValue({
      ok: true,
      value: [],
    });

    await server.inject({
      method: "POST",
      url: "/api/playlists/from-lastfm",
      payload: { source: "loved", limit: 7 },
    });

    expect(mockLastFmClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      7,
    );
  });

  it("returns 503 when the ListenBrainz-backed loved lookup fails", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });
    mockLastFmClient.getUserLovedTracks.mockResolvedValue({
      ok: false,
      error: { type: "NetworkError", message: "down" },
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-lastfm",
      payload: { source: "loved" },
    });

    expect(response.statusCode).toBe(503);
  });
});
