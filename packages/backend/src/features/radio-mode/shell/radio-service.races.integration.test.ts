import { beforeEach, describe, expect, test, vi } from "vitest";
import { Server } from "socket.io";
import { err, ok, type Result } from "@signalform/shared";
import type {
  ClientToServerEvents,
  QueueTrack,
  QueueUpdatedPayload,
  ServerToClientEvents,
} from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
  type LmsError,
  type SearchResult,
} from "../../../adapters/lms-client/index.js";
import type {
  DiscoveryClient,
  SimilarTrack,
} from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import { createRadioEngine, type RadioEngine } from "./radio-service.js";
import { playAndQueue, recordRadioStart } from "./start-pipeline.js";
import {
  acquireRadioProcessing,
  annotateRadioQueueTracks,
  getRadioMarksGeneration,
  getRadioQueueState,
  isRadioModeEnabledForReplenishment,
  recordQueueReplaced,
  recordRadioUrls,
  releaseRadioProcessing,
  resetRadioRuntimeState,
  setGenreRadioContext,
} from "./radio-state.js";
import { runReplenishPipeline } from "./replenish-pipeline.js";

type LogFn = (msg: string, meta?: Readonly<Record<string, unknown>>) => void;
type Deferred<T> = {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
};

const deferred = <T>(): Deferred<T> => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve: (value) => resolve(value) };
};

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
  play: vi.fn<LmsClient["play"]>(),
  addToQueue: vi.fn<LmsClient["addToQueue"]>(),
  getQueue: vi.fn<LmsClient["getQueue"]>(),
  getStatus: vi.fn<LmsClient["getStatus"]>(),
  jumpToTrack: vi.fn<LmsClient["jumpToTrack"]>(),
  removeFromQueue: vi.fn<LmsClient["removeFromQueue"]>(),
};

const getSimilarTracks = vi.fn<DiscoveryClient["getSimilarTracks"]>();
const getTagTopTracks = vi.fn<DiscoveryClient["getTagTopTracks"]>();
const discoveryClient: DiscoveryClient = {
  ...createFakes().client,
  getSimilarTracks,
  getTagTopTracks,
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
const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;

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
  Object.fromEntries(
    annotateRadioQueueTracks(tracks).tracks.map((track) => [
      track.id,
      track.addedBy,
    ]),
  );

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

const queueWithBothCandidates: readonly QueueTrack[] = [
  userTrack,
  queueTrack("hives", 2, { url: HIVES_URL }),
  queueTrack("hancock", 3, { url: HANCOCK_URL }),
];

const createEngine = (): RadioEngine =>
  createRadioEngine(lmsClient, discoveryClient, io, "player-1", logger);

const firstAddStarted = (): Promise<void> =>
  vi.waitFor(() => {
    expect(lmsClient.addToQueue).toHaveBeenCalledTimes(1);
  });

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
  getTagTopTracks.mockReset().mockResolvedValue(ok([]));
  lmsClient.search.mockReset().mockImplementation(async (query) =>
    ok({
      tracks: query.includes("Watermelon Man")
        ? [searchResult("Herbie Hancock", "Watermelon Man", HANCOCK_URL)]
        : [searchResult("The Hives", "Enough Is Enough", HIVES_URL)],
      tidalAvailable: true,
    }),
  );
  lmsClient.play.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.addToQueue.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.removeFromQueue.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.jumpToTrack.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.getQueue.mockReset().mockResolvedValue(ok([userTrack]));
  lmsClient.getStatus.mockReset().mockResolvedValue(
    ok({
      mode: "stop",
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

describe("a replenish whose marks are wiped while an add is in flight", () => {
  const startReplenishWithPendingAdd = (): {
    readonly add: Deferred<Result<void, LmsError>>;
    readonly replenish: Promise<void>;
    readonly engine: RadioEngine;
  } => {
    const add = deferred<Result<void, LmsError>>();
    lmsClient.addToQueue.mockReturnValueOnce(add.promise);
    const engine = createEngine();
    return {
      add,
      engine,
      replenish: engine.handleQueueEnd("Miles Davis", "So What"),
    };
  };

  test("records and adds both candidates when nothing interferes", async () => {
    lmsClient.getQueue
      .mockResolvedValueOnce(ok([userTrack]))
      .mockResolvedValueOnce(ok([userTrack]))
      .mockResolvedValue(ok(queueWithBothCandidates));
    const { add, replenish } = startReplenishWithPendingAdd();
    await firstAddStarted();

    add.resolve(ok(undefined));
    await replenish;

    expect(lmsClient.addToQueue.mock.calls).toEqual([
      [HANCOCK_URL],
      [HIVES_URL],
    ]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      [HANCOCK_URL]: 1,
      [HIVES_URL]: 1,
    });
    expect(lmsClient.jumpToTrack.mock.calls).toEqual([[1]]);
  });

  test("a queue-replacing play: no mark, no further add, no playback advance, no emit", async () => {
    const { add, replenish } = startReplenishWithPendingAdd();
    await firstAddStarted();

    recordQueueReplaced();
    add.resolve(ok(undefined));
    await replenish;

    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(addedByTrackId(queueWithBothCandidates)).toEqual({
      "user-1": "user",
      hives: "user",
      hancock: "user",
    });
    expect(lmsClient.jumpToTrack).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(getRadioQueueState().recentArtists).toEqual([]);
    expect(getRadioQueueState().isProcessing).toBe(false);
  });

  test("a radio start: only the start's own marks remain", async () => {
    const { add, replenish } = startReplenishWithPendingAdd();
    await firstAddStarted();

    recordRadioStart(["tidal://started.flc"], ["Started Artist"]);
    add.resolve(ok(undefined));
    await replenish;

    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "tidal://started.flc": 1,
    });
    expect(getRadioQueueState().recentArtists).toEqual(["Started Artist"]);
    expect(emit).not.toHaveBeenCalled();
  });

  test("a radio disable: the late add is a user track on the next snapshot", async () => {
    const { add, replenish, engine } = startReplenishWithPendingAdd();
    await firstAddStarted();

    const disabled = await engine.setModeEnabled(false);
    add.resolve(ok(undefined));
    await replenish;

    expect(disabled.status).toBe("success");
    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(addedByTrackId(queueWithBothCandidates)).toEqual({
      "user-1": "user",
      hives: "user",
      hancock: "user",
    });
    expect(queueUpdatedPayloads()).toHaveLength(1);
    expect(queueUpdatedPayloads()[0]!.radioModeActive).toBe(false);
  });

  test("reports the stood-down run as superseded", async () => {
    const add = deferred<Result<void, LmsError>>();
    lmsClient.addToQueue.mockReturnValueOnce(add.promise);
    const replenish = createEngine().replenishAfterRemoval(
      "Miles Davis",
      "So What",
    );
    await firstAddStarted();

    recordQueueReplaced();
    add.resolve(ok(undefined));

    expect(await replenish).toEqual({
      status: "skipped",
      reason: "superseded",
    });
  });

  test("still reports a queue that grew before the first add as queue-refilled", async () => {
    lmsClient.getQueue
      .mockResolvedValueOnce(ok([userTrack]))
      .mockResolvedValueOnce(ok([userTrack, queueTrack("user-2", 2)]));

    const outcome = await runReplenishPipeline(
      { lmsClient, logger, io, playerId: "player-1" },
      {
        candidates: [
          {
            name: "Watermelon Man",
            artist: "Herbie Hancock",
            match: 0.9,
            url: "https://example.com/watermelon-man",
          },
        ],
        trigger: "queue-end",
        marksGeneration: getRadioMarksGeneration(),
        recheckQueueFreshness: true,
      },
    );

    expect(outcome).toEqual({ status: "skipped", reason: "queue-refilled" });
    expect(lmsClient.addToQueue).not.toHaveBeenCalled();
  });
});

describe("a radio start flow and the replenish guard", () => {
  const START_URLS = ["tidal://start-1.flc", "tidal://start-2.flc"];

  test("skips a queue-end replenish that fires while the start awaits play, then releases the guard", async () => {
    const play = deferred<Result<void, LmsError>>();
    lmsClient.play.mockReturnValueOnce(play.promise);
    const engine = createEngine();

    const start = playAndQueue({ lmsClient }, START_URLS);
    await engine.handleQueueEnd("Miles Davis", "So What");
    const duringStart = await engine.replenishAfterRemoval(
      "Miles Davis",
      "So What",
    );

    expect(duringStart).toEqual({
      status: "skipped",
      reason: "already-processing",
    });
    expect(getSimilarTracks).not.toHaveBeenCalled();

    play.resolve(ok(undefined));
    await start;

    expect(getRadioQueueState().isProcessing).toBe(false);
    expect(lmsClient.addToQueue.mock.calls).toEqual([["tidal://start-2.flc"]]);
  });

  test("releases the guard when play fails", async () => {
    lmsClient.play.mockResolvedValue(err(lmsDown));

    const started = await playAndQueue({ lmsClient }, START_URLS);

    expect(started).toEqual(err(lmsDown));
    expect(getRadioQueueState().isProcessing).toBe(false);
  });

  test("does not release a guard another holder still has", async () => {
    acquireRadioProcessing();

    const started = await playAndQueue({ lmsClient }, START_URLS);

    expect(started.ok).toBe(true);
    expect(getRadioQueueState().isProcessing).toBe(true);
    releaseRadioProcessing();
    expect(getRadioQueueState().isProcessing).toBe(false);
  });

  test("keeps the guard after an overlapped replenish stood down and settled, until the start itself finishes", async () => {
    const add = deferred<Result<void, LmsError>>();
    const play = deferred<Result<void, LmsError>>();
    lmsClient.addToQueue.mockReturnValueOnce(add.promise);
    lmsClient.play.mockReturnValueOnce(play.promise);
    const engine = createEngine();

    const replenish = engine.replenishAfterRemoval("Miles Davis", "So What");
    await firstAddStarted();
    const start = playAndQueue({ lmsClient }, START_URLS, undefined, () =>
      setGenreRadioContext({ genreName: "jazz", page: 2 }),
    );
    add.resolve(ok(undefined));

    expect(await replenish).toEqual({
      status: "skipped",
      reason: "superseded",
    });
    getSimilarTracks.mockClear();
    await engine.handleQueueEnd("Miles Davis", "So What");
    expect(
      await engine.replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "skipped", reason: "already-processing" });
    expect(getSimilarTracks).not.toHaveBeenCalled();

    play.resolve(ok(undefined));
    await start;

    expect(getRadioQueueState().isProcessing).toBe(false);
    await engine.replenishAfterRemoval("Miles Davis", "So What");
    expect(getTagTopTracks.mock.calls).toEqual([["jazz", 2, 50]]);
    expect(getSimilarTracks).not.toHaveBeenCalled();
  });

  test("two overlapping starts: the guard stays held until the second one finishes", async () => {
    const firstPlay = deferred<Result<void, LmsError>>();
    const secondPlay = deferred<Result<void, LmsError>>();
    lmsClient.play
      .mockReturnValueOnce(firstPlay.promise)
      .mockReturnValueOnce(secondPlay.promise);
    const engine = createEngine();

    const firstStart = playAndQueue({ lmsClient }, START_URLS);
    const secondStart = playAndQueue({ lmsClient }, ["tidal://other.flc"]);
    firstPlay.resolve(ok(undefined));
    await firstStart;

    expect(
      await engine.replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "skipped", reason: "already-processing" });
    expect(getSimilarTracks).not.toHaveBeenCalled();

    secondPlay.resolve(ok(undefined));
    await secondStart;

    expect(getRadioQueueState().isProcessing).toBe(false);
    await engine.replenishAfterRemoval("Miles Davis", "So What");
    expect(getSimilarTracks).toHaveBeenCalledTimes(1);
  });

  test.each([
    {
      name: "a throwing mode callback",
      arrange: (): void => undefined,
      onPlaying: (): void => void decodeURIComponent("%"),
    },
    {
      name: "a failed play",
      arrange: (): void => {
        lmsClient.play.mockResolvedValue(err(lmsDown));
      },
      onPlaying: (): void => undefined,
    },
  ])(
    "releases exactly once after $name: the next holder takes and frees the guard",
    async ({ arrange, onPlaying }) => {
      arrange();

      await playAndQueue({ lmsClient }, START_URLS, undefined, onPlaying).catch(
        () => undefined,
      );

      expect(getRadioQueueState().isProcessing).toBe(false);
      acquireRadioProcessing();
      expect(getRadioQueueState().isProcessing).toBe(true);
      releaseRadioProcessing();
      expect(getRadioQueueState().isProcessing).toBe(false);
    },
  );

  test("still holds the guard during the queue adds, after the mode context is set", async () => {
    const add = deferred<Result<void, LmsError>>();
    lmsClient.addToQueue.mockReturnValueOnce(add.promise);
    const engine = createEngine();

    const start = playAndQueue({ lmsClient }, START_URLS, undefined, () =>
      setGenreRadioContext({ genreName: "jazz", page: 2 }),
    );
    await firstAddStarted();

    expect(getRadioQueueState().genreRadioContext).toEqual({
      genreName: "jazz",
      page: 2,
    });
    expect(
      await engine.replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "skipped", reason: "already-processing" });
    expect(getTagTopTracks).not.toHaveBeenCalled();

    add.resolve(ok(undefined));
    await start;
  });

  test("a replenish right after a successful start sources from the mode the start set", async () => {
    const engine = createEngine();
    await playAndQueue({ lmsClient }, START_URLS, undefined, () =>
      setGenreRadioContext({ genreName: "jazz", page: 2 }),
    );

    await engine.replenishAfterRemoval("Miles Davis", "So What");

    expect(getTagTopTracks.mock.calls).toEqual([["jazz", 2, 50]]);
    expect(getSimilarTracks).not.toHaveBeenCalled();
  });

  test("does not run the mode callback when play fails", async () => {
    lmsClient.play.mockResolvedValue(err(lmsDown));
    const onPlaying = vi.fn();

    await playAndQueue({ lmsClient }, START_URLS, undefined, onPlaying);

    expect(onPlaying).not.toHaveBeenCalled();
  });

  test("stops adding at the first failed add and reports the played track plus the adds before it", async () => {
    lmsClient.addToQueue
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(err(lmsDown))
      .mockResolvedValue(ok(undefined));

    const started = await playAndQueue({ lmsClient }, [
      "tidal://start-1.flc",
      "tidal://start-2.flc",
      "tidal://start-3.flc",
      "tidal://start-4.flc",
      "tidal://start-5.flc",
      "tidal://start-6.flc",
    ]);

    expect(started).toEqual(ok({ tracksAdded: 2 }));
    expect(lmsClient.addToQueue.mock.calls).toEqual([
      ["tidal://start-2.flc"],
      ["tidal://start-3.flc"],
    ]);
    expect(lmsClient.getQueue).toHaveBeenCalledTimes(1);
  });
});

describe("disabling radio mode when the refresh fails after the removals", () => {
  const queueBeforeDisable: readonly QueueTrack[] = [
    queueTrack("radio-played", 1),
    queueTrack("user-current", 2, { isCurrent: true }),
    queueTrack("radio-next", 3),
    queueTrack("user-mid", 4),
    queueTrack("radio-last", 5),
  ];

  test("fails with queue-fetch-failed and forgets the removed tracks, so a manual re-add is a user track", async () => {
    lmsClient.getQueue
      .mockReset()
      .mockResolvedValueOnce(ok(queueBeforeDisable))
      .mockResolvedValueOnce(err(lmsDown));
    const engine = createEngine();
    recordRadioUrls([
      "tidal://radio-next.flc",
      "tidal://radio-played.flc",
      "tidal://radio-last.flc",
    ]);

    const result = await engine.setModeEnabled(false);

    expect(result).toMatchObject({
      status: "failed",
      reason: "queue-fetch-failed",
    });
    expect(lmsClient.removeFromQueue.mock.calls).toEqual([[4], [2]]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "tidal://radio-played.flc": 1,
    });
    expect(
      addedByTrackId([
        queueTrack("radio-played", 1),
        queueTrack("user-current", 2, { isCurrent: true }),
        queueTrack("user-mid", 3),
        queueTrack("radio-last", 4),
        queueTrack("radio-next", 5),
      ]),
    ).toEqual({
      "radio-played": "radio",
      "user-current": "user",
      "user-mid": "user",
      "radio-last": "user",
      "radio-next": "user",
    });
  });

  test("leaves radio mode enabled and replenishable, as before the failed disable", async () => {
    lmsClient.getQueue
      .mockReset()
      .mockResolvedValueOnce(ok(queueBeforeDisable))
      .mockResolvedValueOnce(err(lmsDown));
    const engine = createEngine();
    recordRadioUrls(["tidal://radio-next.flc"]);

    await engine.setModeEnabled(false);

    expect(getRadioQueueState().isEnabled).toBe(true);
    expect(getRadioQueueState().requestedEnabledState).toBeUndefined();
    expect(isRadioModeEnabledForReplenishment()).toBe(true);
    expect(queueUpdatedPayloads()).toEqual([]);
  });
});
