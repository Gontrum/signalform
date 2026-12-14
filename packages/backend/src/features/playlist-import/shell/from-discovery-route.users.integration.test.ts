import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { err, ok } from "@signalform/shared";
import { createDiscoveryPlaylistRoute } from "./from-discovery-route.js";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import {
  ALICE,
  BOB,
  INNA,
  makeUsersConfig,
  userHeader,
} from "../../users/shell/test-fixtures.js";

vi.mock("../../../infrastructure/config/index.js", () => ({
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
}));

import { loadConfig } from "../../../infrastructure/config/index.js";

const lmsClient = (): LmsClient => ({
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

const discoveryClient = (): DiscoveryClient => ({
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

const SOURCES = ["top-tracks", "loved", "recommended"] as const;

describe("POST /api/playlists/from-discovery with user profiles", () => {
  let server: FastifyInstance = Fastify({ logger: false });
  let client: DiscoveryClient = discoveryClient();

  const importFrom = async (
    source: (typeof SOURCES)[number],
    headers: Readonly<Record<string, string>> = {},
  ): Promise<Awaited<ReturnType<FastifyInstance["inject"]>>> =>
    server.inject({
      method: "POST",
      url: "/api/playlists/from-discovery",
      headers,
      payload: { source, limit: 5 },
    });

  const usernamesUsed = (): readonly unknown[] => [
    ...vi.mocked(client.getUserTopTracks).mock.calls.map((c) => c[0]),
    ...vi.mocked(client.getUserLovedTracks).mock.calls.map((c) => c[0]),
    ...vi.mocked(client.getRecommendedTracks).mock.calls.map((c) => c[0]),
  ];

  beforeEach(async () => {
    vi.clearAllMocks();
    client = discoveryClient();
    server = Fastify({ logger: false });
    createDiscoveryPlaylistRoute(server, lmsClient(), client);
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
  });

  it.each(SOURCES)("reads %s for the requesting user only", async (source) => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, BOB])));

    const asAlice = await importFrom(source, userHeader(ALICE));
    const asBob = await importFrom(source, userHeader(BOB));

    expect(asAlice.statusCode).toBe(200);
    expect(asBob.statusCode).toBe(200);
    expect(usernamesUsed()).toEqual(["alice-lb", "bob-lb"]);
  });

  it.each(SOURCES)(
    "returns 400 for %s when the user has no own credentials among two profiles",
    async (source) => {
      vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, INNA])));

      const response = await importFrom(source, userHeader(INNA));

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: "No ListenBrainz username configured",
      });
      expect(usernamesUsed()).toEqual([]);
    },
  );

  it("uses the global account for the only profile without own credentials", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([INNA])));

    const response = await importFrom("loved", userHeader(INNA));

    expect(response.statusCode).toBe(200);
    expect(usernamesUsed()).toEqual(["global-lb"]);
  });

  it("returns 503 when the user's ListenBrainz data is unavailable", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, BOB])));
    vi.mocked(client.getRecommendedTracks).mockResolvedValue(
      err({ type: "NetworkError", message: "down" }),
    );

    const response = await importFrom("recommended", userHeader(BOB));

    expect(response.statusCode).toBe(503);
    expect(usernamesUsed()).toEqual(["bob-lb"]);
  });
});
