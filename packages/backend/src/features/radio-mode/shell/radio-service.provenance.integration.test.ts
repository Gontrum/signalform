import { beforeEach, describe, expect, test, vi } from "vitest";
import { Server } from "socket.io";
import { err, ok } from "@signalform/shared";
import type {
  ClientToServerEvents,
  QueueTrack,
  QueueUpdatedPayload,
  ServerToClientEvents,
} from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
  type SearchResult,
} from "../../../adapters/lms-client/index.js";
import type {
  DiscoveryClient,
  SimilarTrack,
} from "../../../adapters/discovery-client/index.js";
import { createRadioEngine, type RadioEngine } from "./radio-service.js";
import {
  annotateRadioQueueTracks,
  getRadioQueueState,
  recordRadioUrls,
  resetRadioRuntimeState,
  setRequestedRadioModeEnabledState,
} from "./radio-state.js";

type LogFn = (msg: string, meta?: Readonly<Record<string, unknown>>) => void;

const logger = {
  info: vi.fn<LogFn>(),
  warn: vi.fn<LogFn>(),
  error: vi.fn<LogFn>(),
};

const lmsClient = {
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "player-1",
    timeout: 1000,
    retryBaseDelayMs: 0,
  }),
  search: vi.fn<LmsClient["search"]>(),
  addToQueue: vi.fn<LmsClient["addToQueue"]>(),
  getQueue: vi.fn<LmsClient["getQueue"]>(),
  getStatus: vi.fn<LmsClient["getStatus"]>(),
  removeFromQueue: vi.fn<LmsClient["removeFromQueue"]>(),
};

const getSimilarTracks = vi.fn<DiscoveryClient["getSimilarTracks"]>();
const discoveryClient: DiscoveryClient = {
  getSimilarTracks,
  getSimilarArtists: vi.fn<DiscoveryClient["getSimilarArtists"]>(),
  getArtistInfo: vi.fn<DiscoveryClient["getArtistInfo"]>(),
  getAlbumInfo: vi.fn<DiscoveryClient["getAlbumInfo"]>(),
  getArtistTopTracks: vi.fn<DiscoveryClient["getArtistTopTracks"]>(),
  getArtistTopAlbums: vi.fn<DiscoveryClient["getArtistTopAlbums"]>(),
  getTagTopTracks: vi.fn<DiscoveryClient["getTagTopTracks"]>(),
  searchTags: vi.fn<DiscoveryClient["searchTags"]>(),
  getUserTopArtists: vi.fn<DiscoveryClient["getUserTopArtists"]>(),
  getUserTopTracks: vi.fn<DiscoveryClient["getUserTopTracks"]>(),
  getUserLovedTracks: vi.fn<DiscoveryClient["getUserLovedTracks"]>(),
  getUserRecentTracks: vi.fn<DiscoveryClient["getUserRecentTracks"]>(),
  getRecommendedTracks: vi.fn<DiscoveryClient["getRecommendedTracks"]>(),
  nowPlaying: vi.fn<DiscoveryClient["nowPlaying"]>(),
  scrobble: vi.fn<DiscoveryClient["scrobble"]>(),
  love: vi.fn(),
  unlove: vi.fn(),
};

const emit = vi.fn();
const io = new Server<ClientToServerEvents, ServerToClientEvents>();
const roomEmitter = io.to("test-room");
vi.spyOn(roomEmitter, "emit").mockImplementation((event, ...args) => {
  emit(event, ...args);
  return true;
});
vi.spyOn(io, "to").mockReturnValue(roomEmitter);

const HANCOCK_URL = "tidal://watermelon-man.flc";
const HIVES_URL = "tidal://enough-is-enough.flc";

const searchResult = (
  artist: string,
  title: string,
  url: string,
): SearchResult => ({
  id: url,
  title,
  artist,
  album: "Search Album",
  url,
  source: "tidal",
  type: "track",
});

const queueTrack = (
  id: string,
  position: number,
  overrides: Partial<QueueTrack> = {},
): QueueTrack => ({
  id,
  position,
  title: `Title of ${id}`,
  artist: `Artist of ${id}`,
  album: "Queue Album",
  duration: 200,
  isCurrent: false,
  url: `tidal://${id}.flc`,
  ...overrides,
});

const addedByTrackId = (
  tracks: readonly QueueTrack[],
): Readonly<Record<string, QueueTrack["addedBy"]>> =>
  Object.fromEntries(tracks.map((track) => [track.id, track.addedBy]));

const isQueueUpdatedCall = (
  call: readonly unknown[],
): call is readonly ["player.queue.updated", QueueUpdatedPayload] =>
  call[0] === "player.queue.updated";

const queueUpdatedPayloads = (): readonly QueueUpdatedPayload[] =>
  emit.mock.calls.filter(isQueueUpdatedCall).map(([, payload]) => payload);

const similarTrack = (artist: string, name: string): SimilarTrack => ({
  name,
  artist,
  mbid: "",
  match: 0.9,
  duration: 240,
  url: `https://example.com/${encodeURIComponent(name)}`,
});

const userTrack = queueTrack("user-1", 1, { isCurrent: true });

// LMS reports other metadata for the queued radio tracks than the search did,
// and a manually added track sits between them.
const queueAfterReplenish: readonly QueueTrack[] = [
  userTrack,
  queueTrack("lms-101", 2, {
    title: "Watermelon Man (2007 Remaster)",
    artist: "H. Hancock",
    url: HANCOCK_URL,
  }),
  queueTrack("manual-late", 3),
  queueTrack("lms-102", 4, { title: "", artist: "", url: HIVES_URL }),
];

const createEngine = (): RadioEngine =>
  createRadioEngine(lmsClient, discoveryClient, io, "player-1", logger);

beforeEach(() => {
  vi.clearAllMocks();
  emit.mockReset();
  resetRadioRuntimeState();
  getSimilarTracks
    .mockReset()
    .mockResolvedValue(
      ok([
        similarTrack("Herbie Hancock", "Watermelon Man"),
        similarTrack("The Hives", "Enough Is Enough"),
      ]),
    );
  lmsClient.search.mockReset().mockImplementation(async (query) =>
    ok({
      tracks: query.includes("Watermelon Man")
        ? [searchResult("Herbie Hancock", "Watermelon Man", HANCOCK_URL)]
        : [searchResult("The Hives", "Enough Is Enough", HIVES_URL)],
      tidalAvailable: true,
    }),
  );
  lmsClient.addToQueue.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.removeFromQueue.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.getQueue.mockReset();
  lmsClient.getStatus.mockReset().mockResolvedValue(
    ok({
      mode: "play",
      playerConnected: true,
      time: 120,
      duration: 240,
      volume: 50,
      currentTrack: null,
      queuePreview: [],
      shuffle: "off",
      repeat: "off",
    }),
  );
});

describe("radio provenance after a replenish", () => {
  test("marks exactly the added URLs as radio although LMS reports different titles and artists", async () => {
    lmsClient.getQueue
      .mockResolvedValueOnce(ok([userTrack]))
      .mockResolvedValueOnce(ok([userTrack]))
      .mockResolvedValueOnce(ok(queueAfterReplenish));

    await createEngine().handleQueueEnd("Miles Davis", "So What");

    expect(lmsClient.addToQueue.mock.calls).toEqual([
      [HANCOCK_URL],
      [HIVES_URL],
    ]);
    const payloads = queueUpdatedPayloads();
    expect(payloads).toHaveLength(1);
    expect(addedByTrackId(payloads[0]!.tracks)).toEqual({
      "user-1": "user",
      "lms-101": "radio",
      "manual-late": "user",
      "lms-102": "radio",
    });
    expect(payloads[0]!.radioBoundaryIndex).toBe(1);
  });

  test("still marks the added tracks radio on a later good snapshot when the post-add queue refresh fails", async () => {
    lmsClient.getQueue
      .mockResolvedValueOnce(ok([userTrack]))
      .mockResolvedValueOnce(
        err({ type: "NetworkError", message: "queue refresh failed" }),
      );

    const result = await createEngine().replenishAfterRemoval(
      "Miles Davis",
      "So What",
    );

    expect(result).toMatchObject({
      status: "failed",
      reason: "queue-fetch-failed",
    });
    expect(queueUpdatedPayloads()).toEqual([]);
    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(
      addedByTrackId(annotateRadioQueueTracks(queueAfterReplenish).tracks),
    ).toEqual({
      "user-1": "user",
      "lms-101": "radio",
      "manual-late": "user",
      "lms-102": "user",
    });
  });

  test("keeps the mark of a track that was added before radio mode was switched off mid-flight", async () => {
    lmsClient.getQueue
      .mockResolvedValueOnce(ok([userTrack]))
      .mockResolvedValueOnce(ok([userTrack]));
    lmsClient.addToQueue.mockImplementationOnce(async () => {
      setRequestedRadioModeEnabledState(false);
      return ok(undefined);
    });

    await createEngine().handleQueueEnd("Miles Davis", "So What");

    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(queueUpdatedPayloads()).toEqual([]);
    expect(
      addedByTrackId(annotateRadioQueueTracks(queueAfterReplenish).tracks),
    ).toEqual({
      "user-1": "user",
      "lms-101": "radio",
      "manual-late": "user",
      "lms-102": "user",
    });
  });
});

describe("disabling radio mode", () => {
  const queueBeforeDisable: readonly QueueTrack[] = [
    queueTrack("radio-played", 1),
    queueTrack("user-current", 2, { isCurrent: true }),
    queueTrack("radio-next", 3),
    queueTrack("user-mid", 4),
    queueTrack("radio-last", 5),
    queueTrack("user-end", 6),
  ];

  test("removes exactly the upcoming radio tracks, highest index first", async () => {
    const queueAfterDisable = queueBeforeDisable
      .filter((track) => track.id !== "radio-next" && track.id !== "radio-last")
      .map((track, index) => ({ ...track, position: index + 1 }));
    lmsClient.getQueue
      .mockResolvedValueOnce(ok(queueBeforeDisable))
      .mockResolvedValueOnce(ok(queueAfterDisable));
    const engine = createEngine();
    recordRadioUrls([
      "tidal://radio-next.flc",
      "tidal://radio-played.flc",
      "tidal://radio-last.flc",
    ]);

    const result = await engine.setModeEnabled(false);

    expect(result.status).toBe("success");
    expect(lmsClient.removeFromQueue.mock.calls).toEqual([[4], [2]]);
    const payloads = queueUpdatedPayloads();
    expect(payloads).toHaveLength(1);
    expect(payloads[0]!.radioModeActive).toBe(false);
    expect(payloads[0]!.tracks.map((track) => track.id)).toEqual([
      "radio-played",
      "user-current",
      "user-mid",
      "user-end",
    ]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
  });

  test("removes nothing when no radio track is on record", async () => {
    lmsClient.getQueue.mockResolvedValue(ok(queueBeforeDisable));

    const result = await createEngine().setModeEnabled(false);

    expect(result.status).toBe("success");
    expect(lmsClient.removeFromQueue).not.toHaveBeenCalled();
  });

  test("a removal failing midway leaves marks that match the remaining queue", async () => {
    const queueWithUserDuplicate: readonly QueueTrack[] = [
      queueTrack("user-dup", 1, { url: "tidal://dup.flc" }),
      queueTrack("user-current", 2, { isCurrent: true }),
      queueTrack("radio-next", 3),
      queueTrack("radio-dup", 4, { url: "tidal://dup.flc" }),
      queueTrack("radio-last", 5),
    ];
    const remainingQueue = queueWithUserDuplicate.slice(0, 3);
    lmsClient.getQueue
      .mockResolvedValueOnce(ok(queueWithUserDuplicate))
      .mockResolvedValueOnce(ok(remainingQueue));
    lmsClient.removeFromQueue
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(
        err({ type: "NetworkError", message: "LMS went away" }),
      );
    const engine = createEngine();
    recordRadioUrls([
      "tidal://radio-next.flc",
      "tidal://dup.flc",
      "tidal://radio-last.flc",
    ]);

    const result = await engine.setModeEnabled(false);

    expect(result).toEqual({
      status: "failed",
      reason: "queue-update-failed",
      error: "LMS went away",
    });
    expect(lmsClient.removeFromQueue.mock.calls).toEqual([[4], [3], [2]]);
    expect(getRadioQueueState().isEnabled).toBe(true);
    expect(getRadioQueueState().requestedEnabledState).toBeUndefined();
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "tidal://radio-next.flc": 1,
    });
    const payloads = queueUpdatedPayloads();
    expect(payloads).toHaveLength(1);
    expect(payloads[0]!.radioModeActive).toBe(true);
    expect(addedByTrackId(payloads[0]!.tracks)).toEqual({
      "user-dup": "user",
      "user-current": "user",
      "radio-next": "radio",
    });
  });

  test("a removal failing midway still forgets the removed tracks when the queue cannot be fetched", async () => {
    lmsClient.getQueue
      .mockResolvedValueOnce(ok(queueBeforeDisable))
      .mockResolvedValueOnce(
        err({ type: "NetworkError", message: "LMS went away" }),
      );
    lmsClient.removeFromQueue
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(
        err({ type: "NetworkError", message: "LMS went away" }),
      );
    const engine = createEngine();
    recordRadioUrls([
      "tidal://radio-next.flc",
      "tidal://radio-played.flc",
      "tidal://radio-last.flc",
    ]);

    const result = await engine.setModeEnabled(false);

    expect(result.status).toBe("failed");
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "tidal://radio-next.flc": 1,
      "tidal://radio-played.flc": 1,
    });
    expect(queueUpdatedPayloads()).toEqual([]);
  });
});
