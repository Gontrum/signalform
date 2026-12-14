import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok, err, type QueueTrack } from "@signalform/shared";
import { createArtistRadioRoute } from "./route.js";
import { createLmsClient } from "../../../adapters/lms-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type {
  LmsClient,
  LmsConfig,
  SearchResult,
} from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import {
  annotateRadioQueueTracks,
  getRadioQueueState,
  recordRadioUrls,
  resetRadioRuntimeState,
  setRadioRecentArtists,
  setGenreRadioContext,
  setLovedRadioContext,
  setPersonalRadioContext,
} from "../../radio-mode/shell/radio-state.js";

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
  readonly getArtistTopTracks: ReturnType<
    typeof vi.fn<DiscoveryClient["getArtistTopTracks"]>
  >;
  readonly getSimilarArtists: ReturnType<
    typeof vi.fn<DiscoveryClient["getSimilarArtists"]>
  >;
};

const createMockLmsClient = (): MockLmsClient => ({
  ...createLmsClient(defaultLmsConfig),
  search: vi
    .fn<LmsClient["search"]>()
    .mockResolvedValue(ok({ tracks: [], tidalAvailable: true })),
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

const createMockDiscoveryClient = (): MockDiscoveryClient => ({
  ...createFakes().client,
  getArtistTopTracks: vi
    .fn<DiscoveryClient["getArtistTopTracks"]>()
    .mockResolvedValue(ok([])),
  getSimilarArtists: vi
    .fn<DiscoveryClient["getSimilarArtists"]>()
    .mockResolvedValue(ok([])),
});

const parseJson = (body: string): unknown => JSON.parse(body);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const parseCodeBody = (body: string): { readonly code: string } => {
  const parsed = parseJson(body);
  const code =
    isRecord(parsed) && typeof parsed["code"] === "string"
      ? parsed["code"]
      : null;
  expect(code).not.toBeNull();
  return { code: code ?? "" };
};

const makeTopTrack = (
  name: string,
  artist: string,
): {
  readonly name: string;
  readonly artist: string;
  readonly playcount: number;
  readonly listeners: number;
  readonly url: string;
} => ({
  name,
  artist,
  playcount: 1000,
  listeners: 500,
  url: `https://example.com/${artist}/${name}`,
});

const makeSimilarArtist = (
  name: string,
): { readonly name: string; readonly match: number; readonly url: string } => ({
  name,
  match: 0.9,
  url: `https://example.com/${name}`,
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

describe("POST /api/artist-radio/start", () => {
  let server: FastifyInstance;
  let mockLmsClient: MockLmsClient;
  let mockDiscoveryClient: MockDiscoveryClient;

  beforeEach(async () => {
    mockLmsClient = createMockLmsClient();
    mockDiscoveryClient = createMockDiscoveryClient();
    server = Fastify({ logger: false });
    createArtistRadioRoute(server, mockLmsClient, mockDiscoveryClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  // 400: missing/empty artistName body
  it("returns 400 when artistName is missing", async () => {
    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    const body = parseCodeBody(response.body);
    expect(body.code).toBe("INVALID_INPUT");
  });

  it("returns 400 when artistName is empty string", async () => {
    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: { artistName: "" },
    });

    expect(response.statusCode).toBe(400);
    const body = parseCodeBody(response.body);
    expect(body.code).toBe("INVALID_INPUT");
  });

  // 503: both discovery calls fail
  it("returns 503 when both discovery calls fail", async () => {
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      err({ type: "NetworkError", message: "Connection refused" }),
    );
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      err({ type: "NetworkError", message: "Connection refused" }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: { artistName: "Radiohead" },
    });

    expect(response.statusCode).toBe(503);
    const body = parseCodeBody(response.body);
    expect(body.code).toBe("DISCOVERY_UNAVAILABLE");
  });

  // 404: discovery returns tracks but LMS finds nothing
  it("returns 404 when discovery returns tracks but LMS finds no matches", async () => {
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([
        makeTopTrack("Creep", "Radiohead"),
        makeTopTrack("Karma Police", "Radiohead"),
      ]),
    );
    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(ok([]));
    mockLmsClient.search.mockResolvedValue(
      ok({ tracks: [], tidalAvailable: true }),
    );

    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: { artistName: "Radiohead" },
    });

    expect(response.statusCode).toBe(404);
    const body = parseCodeBody(response.body);
    expect(body.code).toBe("NOT_FOUND");
  });

  // 200 happy path: 2 seed tracks + 2 similar artists with 1 track each = 4 tracks
  it("returns 200 with tracksAdded when seeds are found and LMS finds all tracks", async () => {
    mockDiscoveryClient.getArtistTopTracks
      // First call: seed artist top tracks
      .mockResolvedValueOnce(
        ok([
          makeTopTrack("Creep", "Radiohead"),
          makeTopTrack("Karma Police", "Radiohead"),
        ]),
      )
      // Second call: similar artist 1 top tracks
      .mockResolvedValueOnce(ok([makeTopTrack("Glory Box", "Portishead")]))
      // Third call: similar artist 2 top tracks
      .mockResolvedValueOnce(
        ok([makeTopTrack("Unfinished Sympathy", "Massive Attack")]),
      );

    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([
        makeSimilarArtist("Portishead"),
        makeSimilarArtist("Massive Attack"),
      ]),
    );

    mockLmsClient.search
      // 1st seed: "Radiohead Creep"
      .mockResolvedValueOnce(
        ok({
          tracks: [makeSearchResult("file:///creep.flac", "Radiohead")],
          tidalAvailable: true,
        }),
      )
      // 2nd seed: "Portishead Glory Box"
      .mockResolvedValueOnce(
        ok({
          tracks: [makeSearchResult("file:///glory_box.flac", "Portishead")],
          tidalAvailable: true,
        }),
      )
      // 3rd seed: "Massive Attack Unfinished Sympathy"
      .mockResolvedValueOnce(
        ok({
          tracks: [
            makeSearchResult("file:///unfinished.flac", "Massive Attack"),
          ],
          tidalAvailable: true,
        }),
      )
      // 4th seed: "Radiohead Karma Police"
      .mockResolvedValueOnce(
        ok({
          tracks: [makeSearchResult("file:///karma.flac", "Radiohead")],
          tidalAvailable: true,
        }),
      );

    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: { artistName: "Radiohead" },
    });

    expect(response.statusCode).toBe(200);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) ? parsed["artistName"] : undefined).toBe(
      "Radiohead",
    );
    expect(isRecord(parsed) ? parsed["tracksAdded"] : undefined).toBe(4);

    expect(mockLmsClient.play).toHaveBeenCalledWith("file:///creep.flac");
    expect(mockLmsClient.addToQueue).toHaveBeenCalledTimes(3);
  });

  // Graceful degradation: seed artist top tracks fails, similar artists succeed
  it("returns 200 when seed artist top tracks fails but similar artists succeed", async () => {
    mockDiscoveryClient.getArtistTopTracks
      // First call: seed artist fails
      .mockResolvedValueOnce(
        err({ type: "NetworkError", message: "Connection refused" }),
      )
      // Second call: similar artist 1 top tracks
      .mockResolvedValueOnce(ok([makeTopTrack("Glory Box", "Portishead")]))
      // Third call: similar artist 2 top tracks
      .mockResolvedValueOnce(
        ok([makeTopTrack("Unfinished Sympathy", "Massive Attack")]),
      );

    mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
      ok([
        makeSimilarArtist("Portishead"),
        makeSimilarArtist("Massive Attack"),
      ]),
    );

    mockLmsClient.search
      .mockResolvedValueOnce(
        ok({
          tracks: [makeSearchResult("file:///glory_box.flac", "Portishead")],
          tidalAvailable: true,
        }),
      )
      .mockResolvedValueOnce(
        ok({
          tracks: [
            makeSearchResult("file:///unfinished.flac", "Massive Attack"),
          ],
          tidalAvailable: true,
        }),
      );

    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: { artistName: "Radiohead" },
    });

    expect(response.statusCode).toBe(200);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) ? parsed["tracksAdded"] : undefined).toBe(2);
    expect(mockLmsClient.play).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/artist-radio/start and stale radio mode contexts", () => {
  let server: FastifyInstance;
  let mockLmsClient: MockLmsClient;
  let mockDiscoveryClient: MockDiscoveryClient;

  const personalContext = {
    username: "testuser",
    seedArtists: ["Misfits"],
    cycle: 1,
  };

  const start = async (): Promise<number> => {
    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: { artistName: "Fleetwood Mac" },
    });
    return response.statusCode;
  };

  beforeEach(async () => {
    resetRadioRuntimeState();
    setGenreRadioContext({ genreName: "punk", page: 3 });
    setPersonalRadioContext(personalContext);
    setLovedRadioContext({ username: "testuser" });
    mockLmsClient = createMockLmsClient();
    mockDiscoveryClient = createMockDiscoveryClient();
    mockDiscoveryClient.getArtistTopTracks.mockResolvedValue(
      ok([makeTopTrack("Dreams", "Fleetwood Mac")]),
    );
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [makeSearchResult("file:///dreams.flac", "Fleetwood Mac")],
        tidalAvailable: true,
      }),
    );
    server = Fastify({ logger: false });
    createArtistRadioRoute(server, mockLmsClient, mockDiscoveryClient);
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
    resetRadioRuntimeState();
  });

  it("clears all three contexts when the start plays", async () => {
    expect(await start()).toBe(200);

    const state = getRadioQueueState();
    expect(state.genreRadioContext).toBeUndefined();
    expect(state.personalRadioContext).toBeUndefined();
    expect(state.lovedRadioContext).toBeUndefined();
  });

  describe("radio provenance", () => {
    beforeEach(() => {
      recordRadioUrls(["file:///stale.flac"]);
      setRadioRecentArtists(["Misfits"]);
      mockDiscoveryClient.getSimilarArtists.mockResolvedValue(
        ok([makeSimilarArtist("Stevie Nicks")]),
      );
      mockDiscoveryClient.getArtistTopTracks.mockImplementation(
        async (artist) =>
          ok(
            artist === "Stevie Nicks"
              ? [makeTopTrack("Edge of Seventeen", "Stevie Nicks")]
              : [makeTopTrack("Dreams", "Fleetwood Mac")],
          ),
      );
      mockLmsClient.search.mockImplementation(async (query) =>
        ok({
          tracks: [
            query.startsWith("Stevie Nicks")
              ? makeSearchResult("file:///edge.flac", "Stevie Nicks")
              : makeSearchResult("file:///dreams.flac", "Fleetwood Mac"),
          ],
          tidalAvailable: true,
        }),
      );
    });

    it("marks the started tracks as radio, drops the old marks and seeds the recent artists", async () => {
      expect(await start()).toBe(200);

      expect(
        addedByInQueue([
          "file:///dreams.flac",
          "file:///stale.flac",
          "file:///edge.flac",
          "file:///manual.flac",
        ]),
      ).toEqual({
        "file:///dreams.flac": "radio",
        "file:///stale.flac": "user",
        "file:///edge.flac": "radio",
        "file:///manual.flac": "user",
      });
      expect([...getRadioQueueState().recentArtists].sort()).toEqual([
        "Fleetwood Mac",
        "Stevie Nicks",
      ]);
    });

    it("has the started URLs on record before LMS is asked to play", async () => {
      const marksAtPlay = vi.fn();
      mockLmsClient.play.mockImplementation(async () => {
        marksAtPlay(getRadioQueueState().radioUrlCounts);
        return ok(undefined);
      });

      expect(await start()).toBe(200);

      expect(marksAtPlay.mock.calls).toEqual([
        [{ "file:///dreams.flac": 1, "file:///edge.flac": 1 }],
      ]);
    });

    it("restores the old marks and recent artists when LMS refuses to play (503)", async () => {
      mockLmsClient.play.mockResolvedValue(
        err({ type: "NetworkError", message: "ECONNREFUSED" }),
      );

      expect(await start()).toBe(503);

      expect(mockLmsClient.addToQueue).not.toHaveBeenCalled();
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "file:///stale.flac": 1,
      });
      expect(getRadioQueueState().recentArtists).toEqual(["Misfits"]);
    });

    it("forgets a start URL that LMS refused to add, so a later manual add of it is a user track", async () => {
      mockLmsClient.addToQueue.mockResolvedValue(
        err({ type: "NetworkError", message: "ECONNREFUSED" }),
      );
      vi.mocked(mockLmsClient.getQueue).mockResolvedValue(
        ok(queueOf(["file:///dreams.flac"])),
      );

      expect(await start()).toBe(200);

      expect(
        addedByInQueue(["file:///edge.flac", "file:///dreams.flac"]),
      ).toEqual({
        "file:///edge.flac": "user",
        "file:///dreams.flac": "radio",
      });
    });

    it("starts a URL only once when LMS returns it with different padding", async () => {
      mockLmsClient.search.mockImplementation(async (query) =>
        ok({
          tracks: [
            query.startsWith("Stevie Nicks")
              ? makeSearchResult(" file:///dreams.flac ", "Stevie Nicks")
              : makeSearchResult("file:///dreams.flac", "Fleetwood Mac"),
          ],
          tidalAvailable: true,
        }),
      );

      expect(await start()).toBe(200);

      expect(mockLmsClient.play.mock.calls).toEqual([["file:///dreams.flac"]]);
      expect(mockLmsClient.addToQueue).not.toHaveBeenCalled();
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "file:///dreams.flac": 1,
      });
    });

    it("keeps the old marks and recent artists when nothing playable is found (404)", async () => {
      mockLmsClient.search.mockResolvedValue(
        ok({ tracks: [], tidalAvailable: true }),
      );

      expect(await start()).toBe(404);

      expect(addedByInQueue(["file:///stale.flac"])).toEqual({
        "file:///stale.flac": "radio",
      });
      expect(getRadioQueueState().recentArtists).toEqual(["Misfits"]);
    });
  });

  it("keeps the contexts when nothing playable is found (404)", async () => {
    mockLmsClient.search.mockResolvedValue(
      ok({ tracks: [], tidalAvailable: true }),
    );

    expect(await start()).toBe(404);

    const state = getRadioQueueState();
    expect(state.genreRadioContext).toEqual({ genreName: "punk", page: 3 });
    expect(state.personalRadioContext).toEqual(personalContext);
    expect(state.lovedRadioContext).toEqual({ username: "testuser" });
  });

  it("keeps the contexts when LMS refuses to play (503)", async () => {
    mockLmsClient.play.mockResolvedValue(
      err({ type: "NetworkError", message: "ECONNREFUSED" }),
    );

    expect(await start()).toBe(503);

    expect(getRadioQueueState().personalRadioContext).toEqual(personalContext);
  });

  it("keeps the contexts on a validation error (400)", async () => {
    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    expect(getRadioQueueState().personalRadioContext).toEqual(personalContext);
  });
});
