import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok, err } from "@signalform/shared";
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
  readonly getTagTopTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getTagTopTracks"]>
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
  getTagTopTracks: vi
    .fn<DiscoveryClient["getTagTopTracks"]>()
    .mockResolvedValue(ok([])),
  getArtistTopTracks: vi
    .fn<DiscoveryClient["getArtistTopTracks"]>()
    .mockResolvedValue(ok([])),
  getUserTopTracks: vi
    .fn<DiscoveryClient["getUserTopTracks"]>()
    .mockResolvedValue(ok([])),
  getRecommendedTracks: vi
    .fn<DiscoveryClient["getRecommendedTracks"]>()
    .mockResolvedValue(ok([])),
});

const makeConfig = (): AppConfig => ({
  lmsHost: "localhost",
  lmsPort: 9000,
  playerId: "00:00:00:00:00:00",
  fanartApiKey: "",
  language: "en",
  personalRadioEnabled: true,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
  listenBrainzUsername: "lb-user",
});

const UPSTREAM_DOWN = err({
  type: "NetworkError" as const,
  message: "Connection refused",
});

describe("POST /api/playlists/from-discovery error bodies", () => {
  let server: FastifyInstance;
  let mockDiscoveryClient: MockDiscoveryClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(loadConfig).mockReturnValue({ ok: true, value: makeConfig() });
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

  it("returns 400 with the invalid-request body for a malformed payload", async () => {
    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "tag" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Invalid import request" });
  });

  it("returns 400 when the configuration cannot be loaded", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: false,
      error: { type: "PARSE_ERROR", message: "bad json" },
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "tag", tag: "jazz" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Configuration unavailable" });
    expect(mockDiscoveryClient.getTagTopTracks).not.toHaveBeenCalled();
  });

  it("serves tag and artist sources without a ListenBrainz username", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: { ...makeConfig(), listenBrainzUsername: undefined },
    });

    const tagResponse = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "tag", tag: "jazz" },
    });
    const artistResponse = await server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      payload: { source: "artist", artist: "Radiohead" },
    });

    expect(tagResponse.statusCode).toBe(200);
    expect(artistResponse.statusCode).toBe(200);
  });

  it.each([
    { source: "tag", tag: "jazz" },
    { source: "artist", artist: "Radiohead" },
    { source: "top-tracks" },
    { source: "recommended" },
  ])(
    "returns 503 with the discovery-unavailable body for $source",
    async (payload) => {
      mockDiscoveryClient.getTagTopTracks.mockResolvedValue(UPSTREAM_DOWN);
      mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(UPSTREAM_DOWN);
      mockDiscoveryClient.getUserTopTracks.mockResolvedValue(UPSTREAM_DOWN);
      mockDiscoveryClient.getRecommendedTracks.mockResolvedValue(UPSTREAM_DOWN);

      const response = await server.inject({
        method: "POST",
        url: "/api/playlists/from-discovery",
        payload,
      });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: "Discovery unavailable" });
    },
  );

  it("no longer serves the retired import path", async () => {
    const response = await server.inject({
      method: "POST",
      url: "/api/playlists/from-lastfm",
      payload: { source: "tag", tag: "jazz" },
    });

    expect(response.statusCode).toBe(404);
    expect(mockDiscoveryClient.getTagTopTracks).not.toHaveBeenCalled();
  });
});
