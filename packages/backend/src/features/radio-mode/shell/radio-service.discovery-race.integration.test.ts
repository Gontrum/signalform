import { beforeEach, describe, expect, test, vi } from "vitest";
import { Server } from "socket.io";
import { ok } from "@signalform/shared";
import type {
  ClientToServerEvents,
  QueueTrack,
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
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type { ReplenishOutcome } from "../core/types.js";
import { createRadioEngine, type RadioEngine } from "./radio-service.js";
import { recordRadioStart } from "./start-pipeline.js";
import {
  getRadioQueueState,
  recordQueueReplaced,
  resetRadioRuntimeState,
  setGenreRadioContext,
  setRadioRecentArtists,
} from "./radio-state.js";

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
  addToQueue: vi.fn<LmsClient["addToQueue"]>(),
  getQueue: vi.fn<LmsClient["getQueue"]>(),
  getStatus: vi.fn<LmsClient["getStatus"]>(),
  nextTrack: vi.fn<LmsClient["nextTrack"]>(),
  resume: vi.fn<LmsClient["resume"]>(),
  jumpToTrack: vi.fn<LmsClient["jumpToTrack"]>(),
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
const SUPERSEDED = { status: "skipped", reason: "superseded" } as const;

type SimilarTracksResult = Awaited<
  ReturnType<DiscoveryClient["getSimilarTracks"]>
>;
type TagTopTracksResult = Awaited<
  ReturnType<DiscoveryClient["getTagTopTracks"]>
>;

const similarTrack = (artist: string, name: string): SimilarTrack => ({
  name,
  artist,
  mbid: "",
  match: 0.9,
  duration: 240,
  url: `https://example.com/${encodeURIComponent(name)}`,
});

const hancockSimilar: SimilarTracksResult = ok([
  similarTrack("Herbie Hancock", "Watermelon Man"),
]);
const hancockTagTracks: TagTopTracksResult = ok([
  {
    name: "Watermelon Man",
    artist: "Herbie Hancock",
    url: "https://example.com/watermelon-man",
  },
]);

const hancockSearchResult: SearchResult = {
  id: HANCOCK_URL,
  title: "Watermelon Man",
  artist: "Herbie Hancock",
  album: "Search Album",
  url: HANCOCK_URL,
  source: "tidal",
  type: "track",
};

const userTrack: QueueTrack = {
  id: "user-1",
  position: 1,
  title: "So What",
  artist: "Miles Davis",
  album: "Queue Album",
  duration: 200,
  isCurrent: true,
  url: "tidal://user-1.flc",
};

const createEngine = (): RadioEngine =>
  createRadioEngine(lmsClient, discoveryClient, io, "player-1", logger);

const supersededLogs = (): readonly unknown[] =>
  logger.info.mock.calls.filter(
    ([, meta]) => meta?.["event"] === "radio.replenish_superseded",
  );

const expectNoLmsCallAndNoEmit = (): void => {
  expect(lmsClient.getQueue).not.toHaveBeenCalled();
  expect(lmsClient.search).not.toHaveBeenCalled();
  expect(lmsClient.addToQueue).not.toHaveBeenCalled();
  expect(lmsClient.getStatus).not.toHaveBeenCalled();
  expect(lmsClient.nextTrack).not.toHaveBeenCalled();
  expect(lmsClient.resume).not.toHaveBeenCalled();
  expect(lmsClient.jumpToTrack).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  emit.mockReset();
  resetRadioRuntimeState();
  getSimilarTracks.mockReset().mockResolvedValue(hancockSimilar);
  getTagTopTracks.mockReset().mockResolvedValue(hancockTagTracks);
  lmsClient.search
    .mockReset()
    .mockResolvedValue(
      ok({ tracks: [hancockSearchResult], tidalAvailable: true }),
    );
  lmsClient.addToQueue.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.nextTrack.mockReset().mockResolvedValue(ok(undefined));
  lmsClient.resume.mockReset().mockResolvedValue(ok(undefined));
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

describe("a generic replenish whose marks are replaced during the discovery fetch", () => {
  const holdSimilarTracks = (): Deferred<SimilarTracksResult> => {
    const similar = deferred<SimilarTracksResult>();
    getSimilarTracks.mockReturnValueOnce(similar.promise);
    return similar;
  };

  const discoveryStarted = (): Promise<void> =>
    vi.waitFor(() => {
      expect(getSimilarTracks).toHaveBeenCalledTimes(1);
    });

  test("a queue replacement: superseded, no LMS call, no emit, nothing recorded", async () => {
    const similar = holdSimilarTracks();
    const replenish = createEngine().replenishAfterRemoval(
      "Miles Davis",
      "So What",
    );
    await discoveryStarted();

    recordQueueReplaced();
    similar.resolve(hancockSimilar);

    expect(await replenish).toEqual(SUPERSEDED);
    expectNoLmsCallAndNoEmit();
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(getRadioQueueState().recentArtists).toEqual([]);
    expect(supersededLogs()).toHaveLength(1);
    expect(getRadioQueueState().isProcessing).toBe(false);
  });

  test("a radio start on a queue-end trigger: no playback advance, no radio-started emit, only the start's marks and artists remain", async () => {
    const similar = holdSimilarTracks();
    const replenish = createEngine().handleQueueEnd("Miles Davis", "So What");
    await discoveryStarted();

    recordRadioStart(["tidal://started.flc"], ["Started Artist"]);
    similar.resolve(hancockSimilar);
    await replenish;

    expectNoLmsCallAndNoEmit();
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "tidal://started.flc": 1,
    });
    expect(getRadioQueueState().recentArtists).toEqual(["Started Artist"]);
    expect(supersededLogs()).toHaveLength(1);
  });

  test("proceeds normally when nothing interferes during the fetch", async () => {
    const engine = createEngine();
    setRadioRecentArtists(["Nina Simone"]);
    const similar = holdSimilarTracks();
    const replenish = engine.replenishAfterRemoval("Miles Davis", "So What");
    await discoveryStarted();

    similar.resolve(hancockSimilar);

    expect(await replenish).toEqual({ status: "success", tracksAdded: 1 });
    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({ [HANCOCK_URL]: 1 });
    expect(getRadioQueueState().recentArtists).toEqual([
      "Nina Simone",
      "Herbie Hancock",
    ]);
    expect(supersededLogs()).toEqual([]);
  });
});

describe("a genre replenish whose marks are replaced during the discovery fetch", () => {
  const startGenreReplenishWithPendingDiscovery = async (): Promise<{
    readonly tagTracks: Deferred<TagTopTracksResult>;
    readonly replenish: Promise<ReplenishOutcome>;
  }> => {
    const engine = createEngine();
    setGenreRadioContext({ genreName: "jazz", page: 2 });
    setRadioRecentArtists(["Nina Simone"]);
    const tagTracks = deferred<TagTopTracksResult>();
    getTagTopTracks.mockReturnValueOnce(tagTracks.promise);
    const replenish = engine.replenishAfterRemoval("Miles Davis", "So What");
    await vi.waitFor(() => {
      expect(getTagTopTracks.mock.calls).toEqual([["jazz", 2, 50]]);
    });
    return { tagTracks, replenish };
  };

  test("a radio start: superseded, no LMS call, no emit, page and the start's artists untouched", async () => {
    const { tagTracks, replenish } =
      await startGenreReplenishWithPendingDiscovery();

    recordRadioStart(["tidal://started.flc"], ["Started Artist"]);
    tagTracks.resolve(hancockTagTracks);

    expect(await replenish).toEqual(SUPERSEDED);
    expectNoLmsCallAndNoEmit();
    expect(getSimilarTracks).not.toHaveBeenCalled();
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "tidal://started.flc": 1,
    });
    expect(getRadioQueueState().recentArtists).toEqual(["Started Artist"]);
    expect(getRadioQueueState().genreRadioContext).toEqual({
      genreName: "jazz",
      page: 2,
    });
    expect(supersededLogs()).toHaveLength(1);
  });

  test("proceeds normally when nothing interferes during the fetch", async () => {
    const { tagTracks, replenish } =
      await startGenreReplenishWithPendingDiscovery();

    tagTracks.resolve(hancockTagTracks);

    expect(await replenish).toEqual({ status: "success", tracksAdded: 1 });
    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(getRadioQueueState().recentArtists).toEqual([
      "Nina Simone",
      "Herbie Hancock",
    ]);
    expect(getRadioQueueState().genreRadioContext).toEqual({
      genreName: "jazz",
      page: 3,
    });
  });
});
