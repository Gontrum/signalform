import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { err, ok, type QueueTrack, type Result } from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
  type LmsError,
} from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type { TypedSocketIOServer } from "../../../infrastructure/websocket/index.js";
import { createQueueRoute } from "./route.js";
import {
  createRadioEngine,
  type RadioEngine,
} from "../../radio-mode/shell/radio-service.js";
import {
  getRadioQueueState,
  isRadioModeEnabledForReplenishment,
  recordRadioUrls,
  resetRadioRuntimeState,
} from "../../radio-mode/shell/radio-state.js";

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

const lmsClient = {
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "test-player-id",
    timeout: 1000,
    retryBaseDelayMs: 0,
  }),
  search: vi.fn<LmsClient["search"]>(),
  addToQueue: vi.fn<LmsClient["addToQueue"]>(),
  getQueue: vi.fn<LmsClient["getQueue"]>(),
  getStatus: vi.fn<LmsClient["getStatus"]>(),
  removeFromQueue: vi.fn<LmsClient["removeFromQueue"]>(),
  clearQueue: vi.fn<LmsClient["clearQueue"]>(),
};

const getSimilarTracks = vi.fn<DiscoveryClient["getSimilarTracks"]>();
const discoveryClient: DiscoveryClient = {
  ...createFakes().client,
  getSimilarTracks,
};

const createIo = (): TypedSocketIOServer => {
  const io = new Server();
  const roomEmitter = io.to("test-room");
  vi.spyOn(roomEmitter, "emit").mockReturnValue(true);
  vi.spyOn(io, "to").mockReturnValue(roomEmitter);
  return io;
};

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;
const RADIO_URL = "tidal://watermelon-man.flc";

const queueOf = (urls: readonly string[]): readonly QueueTrack[] =>
  urls.map((url, index) => ({
    id: url,
    position: index + 1,
    title: "Title",
    artist: "Artist",
    album: "Album",
    duration: 200,
    isCurrent: index === 0,
    url,
  }));

describe("POST /api/queue/clear racing radio mode", () => {
  let server: FastifyInstance;
  let engine: RadioEngine;

  const postClear = async (): Promise<number> =>
    (await server.inject({ method: "POST", url: "/api/queue/clear" }))
      .statusCode;

  const clearReachedLms = (): Promise<void> =>
    vi.waitFor(() => {
      expect(lmsClient.clearQueue).toHaveBeenCalledTimes(1);
    });

  beforeEach(async () => {
    vi.clearAllMocks();
    resetRadioRuntimeState();
    lmsClient.getQueue.mockReset().mockResolvedValue(ok([]));
    lmsClient.clearQueue.mockReset().mockResolvedValue(ok(undefined));
    lmsClient.addToQueue.mockReset().mockResolvedValue(ok(undefined));
    lmsClient.removeFromQueue.mockReset().mockResolvedValue(ok(undefined));
    lmsClient.search.mockReset().mockResolvedValue(
      ok({
        tracks: [
          {
            id: "1",
            title: "Watermelon Man",
            artist: "Herbie Hancock",
            album: "Album",
            url: RADIO_URL,
            source: "tidal",
            type: "track",
          },
        ],
        tidalAvailable: true,
      }),
    );
    lmsClient.getStatus.mockReset().mockResolvedValue(
      ok({
        mode: "play",
        playerConnected: true,
        time: 1,
        duration: 240,
        volume: 50,
        currentTrack: null,
        queuePreview: [],
        shuffle: "off",
        repeat: "off",
      }),
    );
    getSimilarTracks.mockReset().mockResolvedValue(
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
    const io = createIo();
    engine = createRadioEngine(
      lmsClient,
      discoveryClient,
      io,
      "test-player-id",
      logger,
    );
    server = Fastify();
    createQueueRoute(server, lmsClient, io, "test-player-id");
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
    resetRadioRuntimeState();
  });

  it("keeps an overlapping radio disable's guard intact when the clear fails (503)", async () => {
    const clear = deferred<Result<void, LmsError>>();
    const disableSnapshot = deferred<Result<readonly QueueTrack[], LmsError>>();
    lmsClient.clearQueue.mockReturnValueOnce(clear.promise);
    lmsClient.getQueue.mockReturnValueOnce(disableSnapshot.promise);

    const clearStatus = postClear();
    await clearReachedLms();
    const disable = engine.setModeEnabled(false);
    clear.resolve(err(lmsDown));

    expect(await clearStatus).toBe(503);
    expect(getRadioQueueState().requestedEnabledState).toBe(false);
    expect(isRadioModeEnabledForReplenishment()).toBe(false);
    expect(
      await engine.replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "skipped", reason: "batch-empty" });
    expect(getSimilarTracks).not.toHaveBeenCalled();

    disableSnapshot.resolve(ok([]));
    expect((await disable).status).toBe("success");
    expect(getRadioQueueState().isEnabled).toBe(false);
  });

  it("blocks a replenish while the clear is in flight, without touching the disable guard", async () => {
    const clear = deferred<Result<void, LmsError>>();
    lmsClient.clearQueue.mockReturnValueOnce(clear.promise);

    const clearStatus = postClear();
    await clearReachedLms();

    expect(getRadioQueueState().requestedEnabledState).toBeUndefined();
    expect(getRadioQueueState().isEnabled).toBe(true);
    expect(
      await engine.replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "skipped", reason: "batch-empty" });
    expect(getSimilarTracks).not.toHaveBeenCalled();

    clear.resolve(ok(undefined));
    expect(await clearStatus).toBe(200);
    expect(getRadioQueueState().isEnabled).toBe(false);
  });

  it("allows replenishing again after a failed clear (503)", async () => {
    lmsClient.clearQueue.mockResolvedValue(err(lmsDown));

    expect(await postClear()).toBe(503);

    expect(isRadioModeEnabledForReplenishment()).toBe(true);
    expect(
      await engine.replenishAfterRemoval("Miles Davis", "So What"),
    ).toEqual({ status: "success", tracksAdded: 1 });
    expect(lmsClient.addToQueue.mock.calls).toEqual([[RADIO_URL]]);
  });

  it("keeps blocking while a second clear is still in flight after the first failed", async () => {
    const firstClear = deferred<Result<void, LmsError>>();
    const secondClear = deferred<Result<void, LmsError>>();
    lmsClient.clearQueue
      .mockReturnValueOnce(firstClear.promise)
      .mockReturnValueOnce(secondClear.promise);

    const firstStatus = postClear();
    const secondStatus = postClear();
    await vi.waitFor(() => {
      expect(lmsClient.clearQueue).toHaveBeenCalledTimes(2);
    });
    firstClear.resolve(err(lmsDown));

    expect(await firstStatus).toBe(503);
    expect(isRadioModeEnabledForReplenishment()).toBe(false);

    secondClear.resolve(err(lmsDown));
    expect(await secondStatus).toBe(503);
    expect(isRadioModeEnabledForReplenishment()).toBe(true);
  });

  it("skips a replenish attempted right after LMS confirmed the clear, before the route returns", async () => {
    const clear = deferred<Result<void, LmsError>>();
    lmsClient.clearQueue.mockReturnValueOnce(clear.promise);
    recordRadioUrls([RADIO_URL]);

    const clearStatus = postClear();
    await clearReachedLms();
    const marksAtEachTick = vi.fn();
    const replenishableAtEachTick = vi.fn();
    const attempts = Array.from({ length: 6 }, (_, tick) =>
      Array.from({ length: tick })
        .reduce<Promise<unknown>>(
          (previous) => previous.then(() => undefined),
          clear.promise,
        )
        .then(() => {
          replenishableAtEachTick(isRadioModeEnabledForReplenishment());
          marksAtEachTick(getRadioQueueState().radioUrlCounts);
          return engine.replenishAfterRemoval("Miles Davis", "So What");
        }),
    );
    clear.resolve(ok(undefined));

    expect(await Promise.all(attempts)).toEqual(
      attempts.map(() => ({ status: "skipped", reason: "batch-empty" })),
    );
    expect(await clearStatus).toBe(200);
    expect(replenishableAtEachTick.mock.calls).toEqual(
      attempts.map(() => [false]),
    );
    expect(marksAtEachTick.mock.calls).toEqual(attempts.map(() => [{}]));
    expect(getSimilarTracks).not.toHaveBeenCalled();
    expect(getRadioQueueState().queueClearsInFlight).toBe(0);
  });

  it("releases the in-flight clear when the LMS client throws (500)", async () => {
    lmsClient.clearQueue.mockRejectedValueOnce(new Error("socket hang up"));
    recordRadioUrls([RADIO_URL]);

    expect(await postClear()).toBe(500);

    expect(getRadioQueueState().queueClearsInFlight).toBe(0);
    expect(getRadioQueueState().radioUrlCounts).toEqual({ [RADIO_URL]: 1 });
    expect(isRadioModeEnabledForReplenishment()).toBe(true);
  });

  it("does not re-create a mark for a replenish add that settles after the clear", async () => {
    const add = deferred<Result<void, LmsError>>();
    lmsClient.addToQueue.mockReturnValueOnce(add.promise);
    lmsClient.getQueue.mockResolvedValue(ok(queueOf(["tidal://user.flc"])));

    const replenish = engine.handleQueueEnd("Miles Davis", "So What");
    await vi.waitFor(() => {
      expect(lmsClient.addToQueue).toHaveBeenCalledTimes(1);
    });
    expect(await postClear()).toBe(200);
    add.resolve(ok(undefined));
    await replenish;

    expect(lmsClient.addToQueue.mock.calls).toEqual([[RADIO_URL]]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    lmsClient.getQueue.mockResolvedValue(
      ok(queueOf(["tidal://user.flc", RADIO_URL])),
    );
    const later = await server.inject({ method: "GET", url: "/api/queue" });
    expect(
      later
        .json<{ readonly tracks: readonly QueueTrack[] }>()
        .tracks.map((track) => [track.url, track.addedBy]),
    ).toEqual([
      ["tidal://user.flc", "user"],
      [RADIO_URL, "user"],
    ]);
  });
});
