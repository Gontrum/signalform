import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { err, ok } from "@signalform/shared";
import { createLovedRadioRoute } from "./route.js";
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
    setLovedRadioContext: vi.fn(),
    setRadioModeEnabledState: vi.fn(),
  };
});

import { loadConfig } from "../../../infrastructure/config/index.js";
import { setLovedRadioContext } from "../../radio-mode/index.js";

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
          title: "Teardrop",
          artist: "Massive Attack",
          album: "Mezzanine",
          url: "file:///teardrop.flac",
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
      ok([
        {
          name: "Teardrop",
          artist: "Massive Attack",
          url: "https://x/teardrop",
        },
      ]),
    ),
});

describe("POST /api/loved-radio/start with user profiles", () => {
  let server: FastifyInstance = Fastify({ logger: false });
  let client: DiscoveryClient = discoveryClient();

  const start = async (
    headers: Readonly<Record<string, string>> = {},
  ): Promise<Awaited<ReturnType<FastifyInstance["inject"]>>> =>
    server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
      headers,
    });

  const usernamesUsed = (): readonly unknown[] =>
    vi.mocked(client.getUserLovedTracks).mock.calls.map((c) => c[0]);

  beforeEach(async () => {
    vi.clearAllMocks();
    client = discoveryClient();
    server = Fastify({ logger: false });
    createLovedRadioRoute(server, lmsClient(), client);
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
  });

  it("reads the requesting user's loved tracks and keeps that username for replenish", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, BOB])));

    const response = await start(userHeader(ALICE));

    expect(response.statusCode).toBe(200);
    expect(usernamesUsed()).toEqual(["alice-lb"]);
    expect(setLovedRadioContext).toHaveBeenCalledWith({
      username: "alice-lb",
    });
  });

  it("returns 400 for a user without own credentials among two profiles", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, INNA])));

    const response = await start(userHeader(INNA));

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "No ListenBrainz username configured",
    });
    expect(usernamesUsed()).toEqual([]);
  });

  it("uses the global account for the only profile without own credentials", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([INNA])));

    const response = await start();

    expect(response.statusCode).toBe(200);
    expect(usernamesUsed()).toEqual(["global-lb"]);
    expect(setLovedRadioContext).toHaveBeenCalledWith({
      username: "global-lb",
    });
  });

  it("returns 503 when the user's loved tracks are unavailable", async () => {
    vi.mocked(loadConfig).mockReturnValue(ok(makeUsersConfig([ALICE, BOB])));
    vi.mocked(client.getUserLovedTracks).mockResolvedValue(
      err({ type: "NetworkError", message: "down" }),
    );

    const response = await start(userHeader(BOB));

    expect(response.statusCode).toBe(503);
    expect(usernamesUsed()).toEqual(["bob-lb"]);
  });
});
