import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok } from "@signalform/shared";
import { createLovedRadioRoute } from "./route.js";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import { type DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import {
  getRadioQueueState,
  resetRadioRuntimeState,
  setGenreRadioContext,
  setPersonalRadioContext,
} from "../../radio-mode/shell/radio-state.js";

vi.mock("../../../infrastructure/config/index.js", () => ({
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
  isConfigured: vi.fn(),
  DEFAULT_CONFIG_PATH: "/tmp/test-config.json",
}));

import { loadConfig } from "../../../infrastructure/config/index.js";

const createMockLmsClient = (): LmsClient => ({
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
          title: "Creep",
          artist: "Radiohead",
          album: "Pablo Honey",
          url: "file:///creep.flac",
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

const createMockDiscoveryClient = (): DiscoveryClient => ({
  ...createFakes().client,
  getUserLovedTracks: vi
    .fn<DiscoveryClient["getUserLovedTracks"]>()
    .mockResolvedValue(
      ok([
        {
          name: "Creep",
          artist: "Radiohead",
          url: "https://example.com/Radiohead/Creep",
        },
      ]),
    ),
});

describe("POST /api/loved-radio/start and stale radio mode contexts", () => {
  let server: FastifyInstance;

  beforeEach(async () => {
    resetRadioRuntimeState();
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: {
        lmsHost: "localhost",
        lmsPort: 9000,
        playerId: "00:00:00:00:00:00",
        fanartApiKey: "",
        language: "en",
        personalRadioEnabled: true,
        listenBrainzUsername: "lb-user",
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
      },
    });
    server = Fastify({ logger: false });
    createLovedRadioRoute(
      server,
      createMockLmsClient(),
      createMockDiscoveryClient(),
    );
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
    resetRadioRuntimeState();
  });

  it("leaves only the loved context set when a personal and a genre context are stale", async () => {
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Misfits"],
      cycle: 1,
    });
    setGenreRadioContext({ genreName: "punk", page: 3 });

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(200);
    const state = getRadioQueueState();
    expect(state.lovedRadioContext).toEqual({ username: "lb-user" });
    expect(state.personalRadioContext).toBeUndefined();
    expect(state.genreRadioContext).toBeUndefined();
  });
});
