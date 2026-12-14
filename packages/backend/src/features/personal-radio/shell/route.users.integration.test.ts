import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { err, ok } from "@signalform/shared";
import { createPersonalRadioRoute } from "./route.js";
import { createLmsClient } from "../../../adapters/lms-client/index.js";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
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
import { setPersonalRadioContext } from "../../radio-mode/index.js";

const lmsClient = (): LmsClient => ({
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "00:00:00:00:00:00",
    timeout: 5000,
  }),
  search: vi.fn<LmsClient["search"]>().mockResolvedValue(
    ok({
      tracks: [
        {
          id: "1",
          title: "Roads",
          artist: "Portishead",
          album: "Dummy",
          url: "file:///roads.flac",
          source: "local",
          type: "track",
        },
      ],
      tidalAvailable: true,
    }),
  ),
  play: vi.fn<LmsClient["play"]>().mockResolvedValue(ok(undefined)),
  addToQueue: vi.fn<LmsClient["addToQueue"]>().mockResolvedValue(ok(undefined)),
});

const discoveryClient = (): DiscoveryClient => ({
  ...createFakes().client,
  getUserLovedTracks: vi
    .fn<DiscoveryClient["getUserLovedTracks"]>()
    .mockResolvedValue(
      ok([{ name: "Creep", artist: "Radiohead", url: "https://x/creep" }]),
    ),
  getUserTopArtists: vi
    .fn<DiscoveryClient["getUserTopArtists"]>()
    .mockResolvedValue(ok([])),
  getUserRecentTracks: vi
    .fn<DiscoveryClient["getUserRecentTracks"]>()
    .mockResolvedValue(ok([])),
  getRecommendedTracks: vi
    .fn<DiscoveryClient["getRecommendedTracks"]>()
    .mockResolvedValue(ok([])),
  getSimilarArtists: vi
    .fn<DiscoveryClient["getSimilarArtists"]>()
    .mockResolvedValue(
      ok([{ name: "Portishead", match: 0.9, url: "https://x/portishead" }]),
    ),
  getArtistTopTracks: vi
    .fn<DiscoveryClient["getArtistTopTracks"]>()
    .mockResolvedValue(
      ok([
        {
          name: "Roads",
          artist: "Portishead",
          playcount: 1,
          listeners: 1,
          url: "https://x/roads",
        },
      ]),
    ),
});

const usernamesUsed = (fake: DiscoveryClient): readonly unknown[] => [
  ...new Set([
    ...vi.mocked(fake.getUserLovedTracks).mock.calls.map((c) => c[0]),
    ...vi.mocked(fake.getUserTopArtists).mock.calls.map((c) => c[0]),
    ...vi.mocked(fake.getUserRecentTracks).mock.calls.map((c) => c[0]),
    ...vi.mocked(fake.getRecommendedTracks).mock.calls.map((c) => c[0]),
  ]),
];

describe("POST /api/personal-radio/start with user profiles", () => {
  let server: FastifyInstance = Fastify({ logger: false });
  let client: DiscoveryClient = discoveryClient();

  const start = async (
    headers: Readonly<Record<string, string>> = {},
  ): Promise<Awaited<ReturnType<FastifyInstance["inject"]>>> =>
    server.inject({
      method: "POST",
      url: "/api/personal-radio/start",
      headers,
    });

  beforeEach(async () => {
    vi.clearAllMocks();
    client = discoveryClient();
    server = Fastify({ logger: false });
    createPersonalRadioRoute(server, lmsClient(), client);
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
  });

  it("reads only the requesting user's ListenBrainz history and stores it in the radio context", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, BOB])));

    const response = await start(userHeader(BOB));

    expect(response.statusCode).toBe(200);
    expect(usernamesUsed(client)).toEqual(["bob-lb"]);
    expect(client.getRecommendedTracks).toHaveBeenCalledWith("bob-lb", 15);
    expect(setPersonalRadioContext).toHaveBeenCalledWith(
      expect.objectContaining({ username: "bob-lb" }),
    );
  });

  it("returns 400 for a user without own credentials among two profiles", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, INNA])));

    const response = await start(userHeader(INNA));

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "No ListenBrainz username configured",
    });
    expect(usernamesUsed(client)).toEqual([]);
  });

  it("uses the global account for the only profile without own credentials", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([INNA])));

    const response = await start();

    expect(response.statusCode).toBe(200);
    expect(usernamesUsed(client)).toEqual(["global-lb"]);
  });

  it("returns 503 when the user's ListenBrainz history is unavailable", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, BOB])));
    const outage = err({ type: "NetworkError" as const, message: "down" });
    vi.mocked(client.getUserLovedTracks).mockResolvedValue(outage);
    vi.mocked(client.getUserTopArtists).mockResolvedValue(outage);

    const response = await start(userHeader(ALICE));

    expect(response.statusCode).toBe(503);
    expect(usernamesUsed(client)).toEqual(["alice-lb"]);
  });
});
