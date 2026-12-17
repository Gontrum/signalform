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
} from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type { ReplenishTrigger } from "../core/types.js";
import { createRadioEngine, type RadioEngine } from "./radio-service.js";
import { recordQueueReplaced, resetRadioRuntimeState } from "./radio-state.js";

type LogFn = (msg: string, meta?: Readonly<Record<string, unknown>>) => void;
type PlayerStatus = Extract<
  Awaited<ReturnType<LmsClient["getStatus"]>>,
  { readonly ok: true }
>["value"];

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
  removeFromQueue: vi.fn<LmsClient["removeFromQueue"]>(),
  getQueue: vi.fn<LmsClient["getQueue"]>(),
  getStatus: vi.fn<LmsClient["getStatus"]>(),
  jumpToTrack: vi.fn<LmsClient["jumpToTrack"]>(),
  nextTrack: vi.fn<LmsClient["nextTrack"]>(),
  resume: vi.fn<LmsClient["resume"]>(),
};

const getSimilarTracks = vi.fn<DiscoveryClient["getSimilarTracks"]>();
const discoveryClient: DiscoveryClient = {
  ...createFakes().client,
  getSimilarTracks,
};

const emit = vi.fn();
const io = new Server<ClientToServerEvents, ServerToClientEvents>();
const roomEmitter = io.to("test-room");

const HANCOCK_URL = "tidal://watermelon-man.flc";
const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;
const TRIGGERS: readonly ReplenishTrigger[] = ["queue-end", "queue-remove"];

const status = (mode: PlayerStatus["mode"]): PlayerStatus => ({
  mode,
  playerConnected: true,
  time: 0,
  duration: 240,
  volume: 50,
  currentTrack: null,
  queuePreview: [],
  shuffle: "off",
  repeat: "off",
});

const makeQueue = (
  urls: readonly string[],
  currentIndex: number,
): readonly QueueTrack[] =>
  urls.map((url, index) => ({
    id: url,
    position: index + 1,
    title: `Title of ${url}`,
    artist: `Artist of ${url}`,
    album: "Queue Album",
    duration: 200,
    isCurrent: index === currentIndex,
    url,
  }));

const SINGLE = ["tidal://user-1.flc"];
const THREE = [
  "tidal://user-1.flc",
  "tidal://user-2.flc",
  "tidal://user-3.flc",
];

/** Fake LMS queue: adds append, a jump moves the current track. */
const givenStoppedQueue = (
  urls: readonly string[],
  currentIndex: number,
): void => {
  let queue = makeQueue(urls, currentIndex);
  lmsClient.getQueue.mockImplementation(async () => ok(queue));
  lmsClient.addToQueue.mockImplementation(async (url) => {
    queue = makeQueue(
      [...queue.map((track) => track.url ?? ""), url],
      queue.findIndex((track) => track.isCurrent),
    );
    return ok(undefined);
  });
  lmsClient.jumpToTrack.mockImplementation(async (index) => {
    queue = makeQueue(
      queue.map((track) => track.url ?? ""),
      index,
    );
    return ok(undefined);
  });
};

/** Replaces only the queue fetch that follows the "stop" status. */
const onQueueFetchAfterStop = (fetch: LmsClient["getQueue"]): void => {
  lmsClient.getStatus.mockImplementation(async () => {
    lmsClient.getQueue.mockImplementationOnce(fetch);
    return ok(status("stop"));
  });
};

const createEngine = (): RadioEngine =>
  createRadioEngine(lmsClient, discoveryClient, io, "player-1", logger);

const replenish = async (
  trigger: ReplenishTrigger,
  engine = createEngine(),
): Promise<void> => {
  await (trigger === "queue-end"
    ? engine.handleQueueEnd("Miles Davis", "So What")
    : engine.replenishAfterRemoval("Miles Davis", "So What"));
};

const eventsOf = (log: typeof logger.info): readonly unknown[] =>
  log.mock.calls.map(([, meta]) => meta?.["event"]);

const isQueueUpdatedCall = (
  call: readonly unknown[],
): call is readonly ["player.queue.updated", QueueUpdatedPayload] =>
  call[0] === "player.queue.updated";

const emittedCurrentUrls = (): readonly (string | undefined)[] =>
  emit.mock.calls
    .filter(isQueueUpdatedCall)
    .map(
      ([, payload]) =>
        payload.tracks.find((track: QueueTrack) => track.isCurrent)?.url,
    );

const expectNoMovement = (): void => {
  expect(lmsClient.jumpToTrack).not.toHaveBeenCalled();
  expect(lmsClient.nextTrack).not.toHaveBeenCalled();
  expect(lmsClient.resume).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(roomEmitter, "emit").mockImplementation((event, ...args) => {
    emit(event, ...args);
    return true;
  });
  vi.spyOn(io, "to").mockReturnValue(roomEmitter);
  resetRadioRuntimeState();
  getSimilarTracks.mockResolvedValue(
    ok([
      {
        name: "Watermelon Man",
        artist: "Herbie Hancock",
        mbid: "",
        match: 0.9,
        duration: 240,
        url: "https://example.com/watermelon-man",
      },
    ]),
  );
  lmsClient.search.mockResolvedValue(
    ok({
      tracks: [
        {
          id: HANCOCK_URL,
          title: "Watermelon Man",
          artist: "Herbie Hancock",
          album: "Search Album",
          url: HANCOCK_URL,
          source: "tidal",
          type: "track",
        },
      ],
      tidalAvailable: true,
    }),
  );
  lmsClient.removeFromQueue.mockResolvedValue(ok(undefined));
  lmsClient.nextTrack.mockResolvedValue(ok(undefined));
  lmsClient.resume.mockResolvedValue(ok(undefined));
  lmsClient.getStatus.mockResolvedValue(ok(status("stop")));
});

describe.each(TRIGGERS)("a player stopped at the queue end (%s)", (trigger) => {
  test.each([
    { name: "single-track queue", urls: SINGLE, expectedIndex: 1 },
    { name: "longer queue", urls: THREE, expectedIndex: 3 },
  ])(
    "$name: jumps to index $expectedIndex, never next or resume",
    async ({ urls, expectedIndex }) => {
      givenStoppedQueue(urls, urls.length - 1);

      await replenish(trigger);

      expect(lmsClient.jumpToTrack.mock.calls).toEqual([[expectedIndex]]);
      expect(lmsClient.nextTrack).not.toHaveBeenCalled();
      expect(lmsClient.resume).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          event: "radio.auto_advanced",
          trigger,
          trackIndex: expectedIndex,
        }),
      );
      expect(emittedCurrentUrls()).toEqual([HANCOCK_URL]);
    },
  );

  test("stopped mid-queue: adds the tracks, does not move playback", async () => {
    givenStoppedQueue(THREE, 1);

    await replenish(trigger);

    expectNoMovement();
    expect(lmsClient.addToQueue.mock.calls).toEqual([[HANCOCK_URL]]);
    expect(eventsOf(logger.info)).toContain("radio.replenish_succeeded");
    expect(logger.warn).not.toHaveBeenCalled();
    expect(emittedCurrentUrls()).toEqual([THREE[1]]);
  });

  test("queue fetch failure before the jump: warns, does not move playback", async () => {
    givenStoppedQueue(SINGLE, 0);
    onQueueFetchAfterStop(async () => err(lmsDown));

    await replenish(trigger);

    expectNoMovement();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("could not fetch queue"),
      expect.objectContaining({
        event: "radio.auto_advance_failed",
        trigger,
        error: lmsDown,
      }),
    );
    expect(eventsOf(logger.info)).toContain("radio.replenish_succeeded");
  });

  test("jump failure: warns, the replenish still succeeds", async () => {
    givenStoppedQueue(SINGLE, 0);
    lmsClient.jumpToTrack.mockResolvedValue(err(lmsDown));

    await replenish(trigger);

    expect(lmsClient.jumpToTrack.mock.calls).toEqual([[1]]);
    expect(lmsClient.nextTrack).not.toHaveBeenCalled();
    expect(lmsClient.resume).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("could not advance"),
      expect.objectContaining({
        event: "radio.auto_advance_failed",
        trigger,
        error: lmsDown,
      }),
    );
    expect(eventsOf(logger.info)).not.toContain("radio.auto_advanced");
    expect(eventsOf(logger.info)).toContain("radio.replenish_succeeded");
  });

  test("marks superseded during the queue fetch: no jump", async () => {
    givenStoppedQueue(SINGLE, 0);
    onQueueFetchAfterStop(async () => {
      recordQueueReplaced();
      return ok(makeQueue([...SINGLE, HANCOCK_URL], 0));
    });

    await replenish(trigger);

    expectNoMovement();
    expect(eventsOf(logger.info)).toContain("radio.replenish_superseded");
    expect(emit).not.toHaveBeenCalled();
  });

  test("radio disabled during the queue fetch: no jump", async () => {
    givenStoppedQueue(SINGLE, 0);
    const engine = createEngine();
    onQueueFetchAfterStop(async () => {
      await engine.setModeEnabled(false);
      return ok(makeQueue([...SINGLE, HANCOCK_URL], 0));
    });

    await replenish(trigger, engine);

    expectNoMovement();
    expect(eventsOf(logger.info)).toContain("radio.replenish_aborted_disabled");
    expect(eventsOf(logger.info)).not.toContain("radio.replenish_succeeded");
  });
});

describe("the outcome reported to the queue-remove caller", () => {
  test("is success when the player was stopped mid-queue", async () => {
    givenStoppedQueue(THREE, 1);

    expect(
      await createEngine().replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "success", tracksAdded: 1 });
  });

  test("is success when the jump fails", async () => {
    givenStoppedQueue(SINGLE, 0);
    lmsClient.jumpToTrack.mockResolvedValue(err(lmsDown));

    expect(
      await createEngine().replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "success", tracksAdded: 1 });
  });
});
