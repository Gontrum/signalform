import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok, err } from "@signalform/shared";
import { createLovedRadioRoute } from "./route.js";
import { createLmsClient } from "../../../adapters/lms-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type {
  LmsClient,
  LmsConfig,
  SearchResult,
} from "../../../adapters/lms-client/index.js";
import type {
  DiscoveryClient,
  UserLovedTrack,
} from "../../../adapters/discovery-client/index.js";

// Mock config loading and radio state — resolveRequestUser stays real.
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
    setLovedRadioContext: vi.fn(),
    setRadioModeEnabledState: vi.fn(),
  };
});

import { loadConfig } from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/service.js";
import {
  setLovedRadioContext,
  setRadioModeEnabledState,
} from "../../radio-mode/index.js";

const defaultLmsConfig: LmsConfig = {
  host: "localhost",
  port: 9000,
  playerId: "00:00:00:00:00:00",
  timeout: 5000,
};

type MockLmsClient = LmsClient & {
  readonly search: ReturnType<typeof vi.fn<LmsClient["search"]>>;
  readonly play: ReturnType<typeof vi.fn<LmsClient["play"]>>;
  readonly addToQueue: ReturnType<typeof vi.fn<LmsClient["addToQueue"]>>;
};

type MockDiscoveryClient = DiscoveryClient & {
  readonly getUserLovedTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getUserLovedTracks"]>
  >;
};

const createMockLmsClient = (): MockLmsClient => ({
  ...createLmsClient(defaultLmsConfig),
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
    .mockResolvedValue(ok([])),
});

const parseJson = (body: string): unknown => JSON.parse(body);
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

const makeConfig = (
  listenBrainzUsername: string | undefined = "lb-user",
): { readonly ok: true; readonly value: AppConfig } => ({
  ok: true as const,
  value: {
    lmsHost: "localhost",
    lmsPort: 9000,
    playerId: "00:00:00:00:00:00",
    fanartApiKey: "",
    language: "en" as const,
    personalRadioEnabled: true,
    listenBrainzUsername,
    scrobblingEnabled: false,
    personalRadioDiscovery: 50,
  },
});

const makeLovedTrack = (name: string, artist: string): UserLovedTrack => ({
  name,
  artist,
  url: `https://example.com/${artist}/${name}`,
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

describe("POST /api/loved-radio/start", () => {
  let server: FastifyInstance;
  let mockLmsClient: MockLmsClient;
  let mockDiscoveryClient: MockDiscoveryClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockLmsClient = createMockLmsClient();
    mockDiscoveryClient = createMockDiscoveryClient();
    server = Fastify({ logger: false });
    createLovedRadioRoute(server, mockLmsClient, mockDiscoveryClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("returns 400 without a ListenBrainz username", async () => {
    vi.mocked(loadConfig).mockReturnValue({
      ok: true,
      value: {
        ...makeConfig().value,
        listenBrainzUsername: undefined,
      },
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(400);
    expect(parseJson(response.body)).toEqual({
      error: "No ListenBrainz username configured",
    });
    expect(mockDiscoveryClient.getUserLovedTracks).not.toHaveBeenCalled();
  });

  it("returns 400 when the ListenBrainz username is blank", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeConfig("  "));

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(400);
    expect(mockDiscoveryClient.getUserLovedTracks).not.toHaveBeenCalled();
  });

  it("starts with a ListenBrainz username and no user header", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [makeSearchResult("file:///creep.flac", "Radiohead")],
        tidalAvailable: true,
      }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(200);
    expect(mockDiscoveryClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      200,
    );
    expect(mockLmsClient.play).toHaveBeenCalledWith("file:///creep.flac");
  });

  it("returns 503 when getUserLovedTracks fails", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      err({ type: "NetworkError", message: "Connection refused" }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(503);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && parsed["error"]).toBe("Discovery unavailable");
  });

  it("returns 404 when the loved-tracks list is empty", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(ok([]));

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(404);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && parsed["error"]).toBe("No loved tracks found");
  });

  it("returns 404 when LMS finds no playable tracks", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeConfig());
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([makeLovedTrack("Creep", "Radiohead")]),
    );
    mockLmsClient.search.mockResolvedValue(
      ok({ tracks: [], tidalAvailable: true }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(404);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && parsed["error"]).toBe(
      "No playable tracks found",
    );
  });

  it("uses the ListenBrainz username, plays + enqueues, returns 200 with tracksAdded", async () => {
    vi.mocked(loadConfig).mockReturnValue(makeConfig());
    // Two tracks by the same artist so the search mock is shuffle-invariant.
    mockDiscoveryClient.getUserLovedTracks.mockResolvedValue(
      ok([
        makeLovedTrack("Creep", "Radiohead"),
        makeLovedTrack("No Surprises", "Radiohead"),
      ]),
    );
    const urls = ["file:///creep.flac", "file:///no_surprises.flac"];
    let callCount = 0;
    mockLmsClient.search.mockImplementation(async () => {
      const url = urls[callCount % urls.length] ?? urls[0]!;
      callCount++;
      return ok({
        tracks: [makeSearchResult(url, "Radiohead")],
        tidalAvailable: true,
      });
    });

    const response = await server.inject({
      method: "POST",
      url: "/api/loved-radio/start",
    });

    expect(response.statusCode).toBe(200);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && parsed["tracksAdded"]).toBe(2);

    expect(mockDiscoveryClient.getUserLovedTracks).toHaveBeenCalledWith(
      "lb-user",
      200,
    );
    // First URL is played, remaining are enqueued.
    expect(mockLmsClient.play).toHaveBeenCalledTimes(1);
    expect(mockLmsClient.addToQueue).toHaveBeenCalledTimes(1);

    expect(setLovedRadioContext).toHaveBeenCalledWith({
      username: "lb-user",
    });
    expect(setRadioModeEnabledState).toHaveBeenCalledWith(true);
  });
});
