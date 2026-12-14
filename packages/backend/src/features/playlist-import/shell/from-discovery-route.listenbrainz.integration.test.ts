import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok } from "@signalform/shared";
import { createDiscoveryPlaylistRoute } from "./from-discovery-route.js";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";

vi.mock("../../../infrastructure/config/index.js", () => ({
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
  isConfigured: vi.fn(),
  DEFAULT_CONFIG_PATH: "/tmp/test-config.json",
}));

import { loadConfig } from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/service.js";

type MockDiscoveryClient = DiscoveryClient & {
  readonly getUserTopTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserTopTracks"]>
  >;
  readonly getUserLovedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserLovedTracks"]>
  >;
  readonly getRecommendedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getRecommendedTracks"]>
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

const createMockDiscoveryClient = (): MockDiscoveryClient => ({
  ...createFakes().client,
  getUserTopTracks: vi
    .fn<DiscoveryClient["getUserTopTracks"]>()
    .mockResolvedValue(ok([])),
  getUserLovedTracks: vi
    .fn<DiscoveryClient["getUserLovedTracks"]>()
    .mockResolvedValue(ok([])),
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
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
  listenBrainzUsername: "lb-user",
  ...overrides,
});

describe("POST /api/playlists/from-discovery ListenBrainz gate", () => {
  let server: FastifyInstance;
  let mockDiscoveryClient: MockDiscoveryClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDiscoveryClient = createMockDiscoveryClient();
    server = Fastify({ logger: false });
    createDiscoveryPlaylistRoute(
      server,
      createMockLmsClient(),
      mockDiscoveryClient,
    );
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("serves top-tracks with the ListenBrainz username", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "top-tracks", period: "7day", limit: 7 },
    });

    expect(response.statusCode).toBe(200);
    expect(mockDiscoveryClient.getUserTopTracks).toHaveBeenCalledWith(
      "lb-user",
      "7day",
      7,
    );
  });

  it("serves loved with the ListenBrainz username", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "loved", limit: 9 },
    });

    expect(response.statusCode).toBe(200);
    expect(mockDiscoveryClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      9,
    );
  });

  it("serves recommended with the username and limit", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "recommended", limit: 11 },
    });

    expect(response.statusCode).toBe(200);
    expect(mockDiscoveryClient.getRecommendedTracks).toHaveBeenCalledWith(
      "lb-user",
      11,
    );
  });

  it.each(["top-tracks", "loved", "recommended"] as const)(
    "returns 400 for source %s without a ListenBrainz username",
    async (source) => {
      vi.mocked(loadConfig).mockReturnValue({
        ok: true,
        value: makeConfig({ listenBrainzUsername: undefined }),
      });

      const response = await server.inject({
        method: "POST",
        url: "/api/playlists/from-discovery",
        payload: { source },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: "No ListenBrainz username configured",
      });
      expect(mockDiscoveryClient.getUserTopTracks).not.toHaveBeenCalled();
      expect(mockDiscoveryClient.getUserLovedTracks).not.toHaveBeenCalled();
      expect(mockDiscoveryClient.getRecommendedTracks).not.toHaveBeenCalled();
    },
  );

  it("returns 400 when the ListenBrainz username is whitespace-only", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: makeConfig({ listenBrainzUsername: "   " }),
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "loved" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "No ListenBrainz username configured",
    });
    expect(mockDiscoveryClient.getUserLovedTracks).not.toHaveBeenCalled();
  });

  it("passes the trimmed ListenBrainz username on", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: makeConfig({ listenBrainzUsername: "  lb-user  " }),
    });
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue({
      ok: true,
      value: [],
    });

    await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "loved", limit: 7 },
    });

    expect(mockDiscoveryClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      7,
    );
  });

  it("returns 503 when the ListenBrainz-backed loved lookup fails", async () => {
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue({
      ok: false,
      error: { type: "NetworkError", message: "down" },
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "loved" },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "Discovery unavailable" });
  });
});
