import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { err, ok, type QueueTrack } from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import type { TypedSocketIOServer } from "../../../infrastructure/websocket/index.js";
import { createQueueRoute } from "./route.js";
import {
  getRadioQueueState,
  isRadioModeEnabledForReplenishment,
  recordRadioUrls,
  resetRadioRuntimeState,
  setGenreRadioContext,
  setRadioRecentArtists,
} from "../../radio-mode/shell/radio-state.js";

const lmsClient = {
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "test-player-id",
    timeout: 1000,
    retryBaseDelayMs: 0,
  }),
  getQueue: vi.fn<LmsClient["getQueue"]>(),
  removeFromQueue: vi.fn<LmsClient["removeFromQueue"]>(),
  moveQueueTrack: vi.fn<LmsClient["moveQueueTrack"]>(),
  clearQueue: vi.fn<LmsClient["clearQueue"]>(),
};

const emit = vi.fn();
const createIo = (): TypedSocketIOServer => {
  const io = new Server();
  const roomEmitter = io.to("test-room");
  vi.spyOn(roomEmitter, "emit").mockImplementation((event, ...args) => {
    emit(event, ...args);
    return true;
  });
  vi.spyOn(io, "to").mockReturnValue(roomEmitter);
  return io;
};

const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;

const track = (id: string, url = `tidal://${id}.flc`): QueueTrack => ({
  id,
  position: 0,
  title: `Title of ${id}`,
  artist: `Artist of ${id}`,
  album: "Album",
  duration: 200,
  isCurrent: false,
  url,
  source: "local",
});

const asQueue = (tracks: readonly QueueTrack[]): readonly QueueTrack[] =>
  tracks.map((entry, index) => ({ ...entry, position: index + 1 }));

const without = (
  queue: readonly QueueTrack[],
  ...ids: readonly string[]
): readonly QueueTrack[] =>
  asQueue(queue.filter((entry) => !ids.includes(entry.id)));

// Radio and user tracks alternate, and "dup" exists once as a user track and
// twice as a radio track.
const queue = asQueue([
  track("radio-a"),
  track("user-dup", "tidal://dup.flc"),
  track("radio-dup-1", "tidal://dup.flc"),
  track("user-b"),
  track("radio-dup-2", "tidal://dup.flc"),
  track("user-c"),
]);
const recordedRadioUrls = [
  "tidal://dup.flc",
  "tidal://radio-a.flc",
  "tidal://dup.flc",
];

type QueueBody = {
  readonly tracks: readonly QueueTrack[];
  readonly radioModeActive: boolean;
  readonly radioBoundaryIndex: number | null;
};

const addedByTrackId = (
  tracks: readonly QueueTrack[],
): Readonly<Record<string, QueueTrack["addedBy"]>> =>
  Object.fromEntries(tracks.map((entry) => [entry.id, entry.addedBy]));

describe("queue routes and radio provenance", () => {
  let server: FastifyInstance;

  const post = async (
    url: string,
    payload: Record<string, unknown>,
  ): Promise<{ readonly statusCode: number; readonly body: QueueBody }> => {
    const response = await server.inject({ method: "POST", url, payload });
    return {
      statusCode: response.statusCode,
      body: response.body === "" ? undefined : JSON.parse(response.body),
    };
  };

  const projectedLater = async (
    tracks: readonly QueueTrack[],
  ): Promise<Readonly<Record<string, QueueTrack["addedBy"]>>> => {
    lmsClient.getQueue.mockResolvedValueOnce(ok(tracks));
    const response = await server.inject({ method: "GET", url: "/api/queue" });
    return addedByTrackId(response.json<QueueBody>().tracks);
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    emit.mockReset();
    lmsClient.getQueue.mockReset();
    lmsClient.removeFromQueue.mockReset().mockResolvedValue(ok(undefined));
    lmsClient.moveQueueTrack.mockReset().mockResolvedValue(ok(undefined));
    lmsClient.clearQueue.mockReset().mockResolvedValue(ok(undefined));
    resetRadioRuntimeState();
    recordRadioUrls(recordedRadioUrls);
    server = Fastify();
    createQueueRoute(server, lmsClient, createIo(), "test-player-id");
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
    resetRadioRuntimeState();
  });

  it("starts from a queue whose radio tracks are interleaved with user tracks", async () => {
    expect(await projectedLater(queue)).toEqual({
      "radio-a": "radio",
      "user-dup": "user",
      "radio-dup-1": "radio",
      "user-b": "user",
      "radio-dup-2": "radio",
      "user-c": "user",
    });
  });

  describe("POST /api/queue/remove", () => {
    it("forgets a removed radio track and keeps the other marks, without a radio controller", async () => {
      const after = without(queue, "radio-dup-1");
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(ok(after));

      const { statusCode, body } = await post("/api/queue/remove", {
        trackIndex: 2,
      });

      expect(statusCode).toBe(200);
      expect(lmsClient.removeFromQueue.mock.calls).toEqual([[2]]);
      expect(addedByTrackId(body.tracks)).toEqual({
        "radio-a": "radio",
        "user-dup": "user",
        "user-b": "user",
        "radio-dup-2": "radio",
        "user-c": "user",
      });
      expect(body.radioBoundaryIndex).toBe(0);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
        "tidal://dup.flc": 1,
      });
      expect(emit).toHaveBeenCalledWith(
        "player.queue.updated",
        expect.objectContaining({ tracks: body.tracks }),
      );
    });

    it("keeps every radio mark when a user track is removed", async () => {
      const after = without(queue, "user-dup");
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(ok(after));

      const { statusCode, body } = await post("/api/queue/remove", {
        trackIndex: 1,
      });

      expect(statusCode).toBe(200);
      expect(addedByTrackId(body.tracks)).toEqual({
        "radio-a": "radio",
        "radio-dup-1": "radio",
        "user-b": "user",
        "radio-dup-2": "radio",
        "user-c": "user",
      });
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
        "tidal://dup.flc": 2,
      });
    });

    it("does not snapshot the queue first when no radio track is on record and no controller is set", async () => {
      resetRadioRuntimeState();
      lmsClient.getQueue.mockResolvedValueOnce(ok(without(queue, "radio-a")));

      const { statusCode, body } = await post("/api/queue/remove", {
        trackIndex: 0,
      });

      expect(statusCode).toBe(200);
      expect(lmsClient.getQueue).toHaveBeenCalledTimes(1);
      expect(body.tracks.every((entry) => entry.addedBy === "user")).toBe(true);
    });

    it("clamps against the post-removal queue when the pre-removal snapshot fails", async () => {
      const after = without(queue, "radio-a");
      lmsClient.getQueue
        .mockResolvedValueOnce(err(lmsDown))
        .mockResolvedValueOnce(ok(after));

      const { statusCode, body } = await post("/api/queue/remove", {
        trackIndex: 0,
      });

      expect(statusCode).toBe(200);
      expect(addedByTrackId(body.tracks)).toEqual({
        "user-dup": "user",
        "radio-dup-1": "radio",
        "user-b": "user",
        "radio-dup-2": "radio",
        "user-c": "user",
      });
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://dup.flc": 2,
      });
    });

    it("falls back to 204 when the post-removal refresh fails, and still forgets the removed radio track", async () => {
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(err(lmsDown));

      const { statusCode } = await post("/api/queue/remove", { trackIndex: 4 });

      expect(statusCode).toBe(204);
      expect(await projectedLater(without(queue, "radio-dup-2"))).toEqual({
        "radio-a": "radio",
        "user-dup": "user",
        "radio-dup-1": "radio",
        "user-b": "user",
        "user-c": "user",
      });
    });

    it("returns 503 and keeps every mark when LMS refuses the removal", async () => {
      lmsClient.getQueue.mockResolvedValueOnce(ok(queue));
      lmsClient.removeFromQueue.mockResolvedValue(err(lmsDown));

      const { statusCode } = await post("/api/queue/remove", { trackIndex: 2 });

      expect(statusCode).toBe(503);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
        "tidal://dup.flc": 2,
      });
    });

    it("returns 400 for an invalid index without touching LMS or the marks", async () => {
      const { statusCode } = await post("/api/queue/remove", {
        trackIndex: -1,
      });

      expect(statusCode).toBe(400);
      expect(lmsClient.getQueue).not.toHaveBeenCalled();
      expect(lmsClient.removeFromQueue).not.toHaveBeenCalled();
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
        "tidal://dup.flc": 2,
      });
    });
  });

  describe("POST /api/queue/remove-batch", () => {
    it("forgets the removed radio tracks and keeps the right mark on every remaining track", async () => {
      const after = without(queue, "radio-dup-1", "user-b", "radio-dup-2");
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(ok(after));

      const { statusCode, body } = await post("/api/queue/remove-batch", {
        trackIndices: [2, 4, 3],
      });

      expect(statusCode).toBe(200);
      expect(lmsClient.removeFromQueue.mock.calls).toEqual([[4], [3], [2]]);
      expect(addedByTrackId(body.tracks)).toEqual({
        "radio-a": "radio",
        "user-dup": "user",
        "user-c": "user",
      });
      expect(body.radioBoundaryIndex).toBe(0);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
      });
    });

    it("keeps the surviving radio duplicate marked when the user duplicate and another radio track go", async () => {
      const after = without(queue, "radio-a", "user-dup");
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(ok(after));

      const { body } = await post("/api/queue/remove-batch", {
        trackIndices: [0, 1],
      });

      expect(addedByTrackId(body.tracks)).toEqual({
        "radio-dup-1": "radio",
        "user-b": "user",
        "radio-dup-2": "radio",
        "user-c": "user",
      });
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://dup.flc": 2,
      });
    });

    it("clamps against the post-removal queue when the pre-removal snapshot fails", async () => {
      const after = without(queue, "radio-a", "radio-dup-2");
      lmsClient.getQueue
        .mockResolvedValueOnce(err(lmsDown))
        .mockResolvedValueOnce(ok(after));

      const { statusCode, body } = await post("/api/queue/remove-batch", {
        trackIndices: [0, 4],
      });

      expect(statusCode).toBe(200);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://dup.flc": 2,
      });
      expect(addedByTrackId(body.tracks)).toMatchObject({
        "user-b": "user",
        "user-c": "user",
      });
    });

    it("falls back to 204 when the post-removal refresh fails, and still forgets the removed radio tracks", async () => {
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(err(lmsDown));

      const { statusCode } = await post("/api/queue/remove-batch", {
        trackIndices: [0, 4],
      });

      expect(statusCode).toBe(204);
      expect(
        await projectedLater(without(queue, "radio-a", "radio-dup-2")),
      ).toEqual({
        "user-dup": "user",
        "radio-dup-1": "radio",
        "user-b": "user",
        "user-c": "user",
      });
    });

    it("returns 503 and keeps every mark when LMS refuses the first removal", async () => {
      lmsClient.getQueue.mockResolvedValue(ok(queue));
      lmsClient.removeFromQueue.mockResolvedValue(err(lmsDown));

      const { statusCode } = await post("/api/queue/remove-batch", {
        trackIndices: [0, 4],
      });

      expect(statusCode).toBe(503);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
        "tidal://dup.flc": 2,
      });
    });

    it("returns 503 and forgets only the removed radio track when a later removal fails", async () => {
      const remaining = without(queue, "radio-dup-2");
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(ok(remaining));
      lmsClient.removeFromQueue
        .mockResolvedValueOnce(ok(undefined))
        .mockResolvedValueOnce(err(lmsDown));

      const { statusCode } = await post("/api/queue/remove-batch", {
        trackIndices: [2, 4],
      });

      expect(statusCode).toBe(503);
      expect(lmsClient.removeFromQueue.mock.calls).toEqual([[4], [2]]);
      expect(await projectedLater(remaining)).toEqual({
        "radio-a": "radio",
        "user-dup": "user",
        "radio-dup-1": "radio",
        "user-b": "user",
        "user-c": "user",
      });
      expect(emit).toHaveBeenCalledWith(
        "player.queue.updated",
        expect.objectContaining({ tracks: expect.any(Array) }),
      );
    });

    it("drops the mark of a track LMS removed although it reported a failure", async () => {
      const remaining = without(queue, "radio-a");
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(ok(remaining));
      lmsClient.removeFromQueue.mockResolvedValue(err(lmsDown));

      const { statusCode } = await post("/api/queue/remove-batch", {
        trackIndices: [0],
      });

      expect(statusCode).toBe(503);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://dup.flc": 2,
      });
    });

    it("returns 503 with the exact removal on record when the queue cannot be fetched after the failure", async () => {
      lmsClient.getQueue
        .mockResolvedValueOnce(ok(queue))
        .mockResolvedValueOnce(err(lmsDown));
      lmsClient.removeFromQueue
        .mockResolvedValueOnce(ok(undefined))
        .mockResolvedValueOnce(err(lmsDown));

      const { statusCode } = await post("/api/queue/remove-batch", {
        trackIndices: [2, 4],
      });

      expect(statusCode).toBe(503);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
        "tidal://dup.flc": 1,
      });
      expect(emit).not.toHaveBeenCalled();
    });

    it("returns 400 for an empty index list without touching LMS", async () => {
      const { statusCode } = await post("/api/queue/remove-batch", {
        trackIndices: [],
      });

      expect(statusCode).toBe(400);
      expect(lmsClient.getQueue).not.toHaveBeenCalled();
      expect(lmsClient.removeFromQueue).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/queue/reorder", () => {
    const reordered = asQueue([
      queue[1]!,
      queue[2]!,
      queue[3]!,
      queue[0]!,
      queue[4]!,
      queue[5]!,
    ]);

    it("keeps the marks on the moved tracks", async () => {
      lmsClient.getQueue.mockResolvedValueOnce(ok(reordered));

      const { statusCode, body } = await post("/api/queue/reorder", {
        fromIndex: 0,
        toIndex: 3,
      });

      expect(statusCode).toBe(200);
      expect(lmsClient.moveQueueTrack).toHaveBeenCalledWith(0, 3);
      expect(addedByTrackId(body.tracks)).toEqual({
        "user-dup": "user",
        "radio-dup-1": "radio",
        "user-b": "user",
        "radio-a": "radio",
        "radio-dup-2": "radio",
        "user-c": "user",
      });
      expect(body.radioBoundaryIndex).toBe(1);
      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://radio-a.flc": 1,
        "tidal://dup.flc": 2,
      });
    });

    it("falls back to 204 when the refresh fails and keeps the marks for the next read", async () => {
      lmsClient.getQueue.mockResolvedValueOnce(err(lmsDown));

      const { statusCode } = await post("/api/queue/reorder", {
        fromIndex: 0,
        toIndex: 3,
      });

      expect(statusCode).toBe(204);
      expect((await projectedLater(reordered))["radio-a"]).toBe("radio");
    });

    it("returns 503 when LMS refuses the move", async () => {
      lmsClient.moveQueueTrack.mockResolvedValue(err(lmsDown));

      const { statusCode } = await post("/api/queue/reorder", {
        fromIndex: 0,
        toIndex: 3,
      });

      expect(statusCode).toBe(503);
      expect(lmsClient.getQueue).not.toHaveBeenCalled();
    });

    it("returns 400 for a missing index", async () => {
      const { statusCode } = await post("/api/queue/reorder", {
        fromIndex: 4,
      });

      expect(statusCode).toBe(400);
      expect(lmsClient.moveQueueTrack).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/queue/clear", () => {
    beforeEach(() => {
      setRadioRecentArtists(["Fleetwood Mac"]);
      setGenreRadioContext({ genreName: "punk", page: 3 });
    });

    it("returns 503 with radio still enabled and every mark intact when LMS refuses to clear", async () => {
      lmsClient.clearQueue.mockResolvedValue(err(lmsDown));

      const { statusCode } = await post("/api/queue/clear", {});

      expect(statusCode).toBe(503);
      const state = getRadioQueueState();
      expect(state.isEnabled).toBe(true);
      expect(isRadioModeEnabledForReplenishment()).toBe(true);
      expect(state.recentArtists).toEqual(["Fleetwood Mac"]);
      expect(state.genreRadioContext).toEqual({ genreName: "punk", page: 3 });
      expect(await projectedLater(queue)).toEqual({
        "radio-a": "radio",
        "user-dup": "user",
        "radio-dup-1": "radio",
        "user-b": "user",
        "radio-dup-2": "radio",
        "user-c": "user",
      });
    });

    it("blocks replenishment while LMS clears, without committing the disabled state early", async () => {
      const duringClear = vi.fn();
      lmsClient.clearQueue.mockImplementation(async () => {
        duringClear({
          replenishes: isRadioModeEnabledForReplenishment(),
          isEnabled: getRadioQueueState().isEnabled,
          marks: Object.keys(getRadioQueueState().radioUrlCounts).length,
        });
        return ok(undefined);
      });
      lmsClient.getQueue.mockResolvedValueOnce(ok([]));

      const { statusCode, body } = await post("/api/queue/clear", {});

      expect(statusCode).toBe(200);
      expect(duringClear.mock.calls).toEqual([
        [{ replenishes: false, isEnabled: true, marks: 2 }],
      ]);
      expect(body.radioModeActive).toBe(false);
      const state = getRadioQueueState();
      expect(state.isEnabled).toBe(false);
      expect(state.requestedEnabledState).toBeUndefined();
      expect(state.radioUrlCounts).toEqual({});
      expect(state.recentArtists).toEqual([]);
      expect(state.genreRadioContext).toBeUndefined();
    });
  });
});
