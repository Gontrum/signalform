import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { err, ok, type QueueTrack } from "@signalform/shared";
import { createLovedRadioRoute } from "./route.js";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import { type DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import {
  annotateRadioQueueTracks,
  getRadioQueueState,
  recordRadioUrls,
  resetRadioRuntimeState,
  setRadioRecentArtists,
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

const addedByInQueue = (
  urls: readonly string[],
): Readonly<Record<string, string | undefined>> =>
  Object.fromEntries(
    annotateRadioQueueTracks(
      urls.map((url, index) => ({
        id: url,
        position: index + 1,
        title: "Title reported by LMS",
        artist: "Artist reported by LMS",
        album: "Album",
        duration: 200,
        isCurrent: index === 0,
        url,
      })),
    ).tracks.map((track) => [track.id, track.addedBy]),
  );

const createMockLmsClient = (): LmsClient => ({
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "00:00:00:00:00:00",
    timeout: 5000,
  }),
  search: vi.fn<LmsClient["search"]>().mockImplementation(async (query) =>
    ok({
      tracks: [
        query === "Portishead Roads"
          ? {
              id: "2",
              title: "Roads",
              artist: "Portishead",
              album: "Dummy",
              url: "file:///roads.flac",
              source: "local",
              type: "track",
            }
          : {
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
  getQueue: vi.fn<LmsClient["getQueue"]>().mockResolvedValue(ok([])),
});

const queueOf = (urls: readonly string[]): readonly QueueTrack[] =>
  urls.map((url, index) => ({
    id: url,
    position: index + 1,
    title: "Title reported by LMS",
    artist: "Artist reported by LMS",
    album: "Album",
    duration: 200,
    isCurrent: index === 0,
    url,
  }));

const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;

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
        {
          name: "Roads",
          artist: "Portishead",
          url: "https://example.com/Portishead/Roads",
        },
      ]),
    ),
});

describe("POST /api/loved-radio/start and stale radio mode contexts", () => {
  let server: FastifyInstance;
  let lmsClient: LmsClient;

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
    lmsClient = createMockLmsClient();
    server = Fastify({ logger: false });
    createLovedRadioRoute(server, lmsClient, createMockDiscoveryClient());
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

  it("marks the started tracks as radio, drops the old marks and seeds the recent artists", async () => {
    recordRadioUrls(["file:///stale.flac"]);
    setRadioRecentArtists(["Fleetwood Mac"]);

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ tracksAdded: 2 });
    expect(
      addedByInQueue([
        "file:///roads.flac",
        "file:///stale.flac",
        "file:///creep.flac",
        "file:///manual.flac",
      ]),
    ).toEqual({
      "file:///roads.flac": "radio",
      "file:///stale.flac": "user",
      "file:///creep.flac": "radio",
      "file:///manual.flac": "user",
    });
    expect([...getRadioQueueState().recentArtists].sort()).toEqual([
      "Portishead",
      "Radiohead",
    ]);
  });

  it("restores the old marks and recent artists when LMS refuses to play (503)", async () => {
    recordRadioUrls(["file:///stale.flac", "file:///stale.flac"]);
    setRadioRecentArtists(["Fleetwood Mac"]);
    setGenreRadioContext({ genreName: "punk", page: 3 });
    vi.mocked(lmsClient.play).mockResolvedValue(err(lmsDown));

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "LMS unavailable" });
    expect(lmsClient.addToQueue).not.toHaveBeenCalled();
    const state = getRadioQueueState();
    expect(state.radioUrlCounts).toEqual({ "file:///stale.flac": 2 });
    expect(state.recentArtists).toEqual(["Fleetwood Mac"]);
    expect(state.lovedRadioContext).toBeUndefined();
    expect(state.genreRadioContext).toEqual({ genreName: "punk", page: 3 });
  });

  it("forgets a start URL that LMS refused to add and reports only the track it started", async () => {
    vi.mocked(lmsClient.addToQueue).mockResolvedValue(err(lmsDown));
    vi.mocked(lmsClient.getQueue).mockImplementation(async () =>
      ok(queueOf(vi.mocked(lmsClient.play).mock.calls.map(([url]) => url))),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ tracksAdded: 1 });
    const playedUrl = vi.mocked(lmsClient.play).mock.calls[0]![0];
    const refusedUrl = vi.mocked(lmsClient.addToQueue).mock.calls[0]![0];
    expect(getRadioQueueState().radioUrlCounts).toEqual({ [playedUrl]: 1 });
    expect(addedByInQueue([refusedUrl, playedUrl])).toEqual({
      [refusedUrl]: "user",
      [playedUrl]: "radio",
    });
  });
});
