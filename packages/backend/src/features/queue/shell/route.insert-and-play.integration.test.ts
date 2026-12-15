import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { err, ok, type QueueTrack } from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
  type LmsError,
} from "../../../adapters/lms-client/index.js";
import type { TypedSocketIOServer } from "../../../infrastructure/websocket/index.js";
import {
  lastUserTransportCommandAt,
  resetUserTransportCommands,
} from "../../../infrastructure/transport-commands.js";
import {
  getRadioQueueState,
  recordRadioUrls,
  resetRadioRuntimeState,
  setGenreRadioContext,
  setRadioRecentArtists,
} from "../../radio-mode/shell/radio-state.js";
import { createQueueRoute } from "./route.js";

const A = "tidal://a.flc";
const B = "tidal://b.flc";
const C = "tidal://c.flc";
const X = "tidal://x.flc";
const Y = "tidal://y.flc";
const Z = "tidal://z.flc";

const lmsDown: LmsError = { type: "NetworkError", message: "ECONNREFUSED" };

const unexpectedQueueBody = {
  error: "PLAYBACK_FAILED",
  message: "Queue operation failed. Please try again.",
};

const QUEUE_READ_WINDOW = 999;

type Player = {
  readonly urls: readonly string[];
  readonly currentIndex: number;
  readonly mode: "play" | "pause" | "stop";
};

type Failure = { readonly call: string; readonly nth: number };

type FakeLms = {
  readonly client: LmsClient;
  readonly player: () => Player;
  readonly calls: () => readonly string[];
  readonly transportRecordedAtJump: () => boolean | undefined;
};

const toQueue = ({ urls, currentIndex }: Player): readonly QueueTrack[] =>
  urls.slice(0, QUEUE_READ_WINDOW).map((url, index) => ({
    id: String(index),
    position: index + 1,
    title: url,
    artist: "Artist",
    album: "Album",
    duration: 200,
    isCurrent: index === currentIndex,
    url,
  }));

// Models the LMS 9.1 playlist commands in play order, including its playlist limit.
const createFakeLms = (
  initial: Player,
  options: {
    readonly failure?: Failure;
    readonly maxLength?: number;
    readonly insertAddsNothing?: boolean;
    readonly betweenInsertAndRead?: (player: Player) => Player;
    readonly unplayableUrl?: string;
  } = {},
): FakeLms => {
  const { failure, maxLength = Number.POSITIVE_INFINITY } = options;
  let player = initial;
  let calls: readonly string[] = [];
  let transportRecordedAtJump: boolean | undefined;

  const fails = (call: string, argument?: string | number): boolean => {
    calls = [...calls, argument === undefined ? call : `${call} ${argument}`];
    const count = calls.filter((entry) => entry.split(" ")[0] === call).length;
    return failure?.call === call && failure.nth === count;
  };

  const apply = (next: Player): void => {
    const excess = Math.max(0, next.urls.length - maxLength);
    const droppedPlayed = Math.min(excess, next.currentIndex);
    player = {
      ...next,
      urls: next.urls.slice(droppedPlayed).slice(0, maxLength),
      currentIndex: next.currentIndex - droppedPlayed,
    };
  };

  const client: LmsClient = {
    ...createLmsClient({
      host: "localhost",
      port: 9000,
      playerId: "test-player-id",
      timeout: 1000,
      retryBaseDelayMs: 0,
    }),
    getQueue: async () => {
      if (fails("getQueue")) {
        return err(lmsDown);
      }
      const reads = calls.filter((entry) => entry === "getQueue");
      if (reads.length === 2) {
        player = options.betweenInsertAndRead?.(player) ?? player;
      }
      return ok(toQueue(player));
    },
    play: async (url) => {
      if (fails("play", url)) {
        return err(lmsDown);
      }
      apply({ urls: [url], currentIndex: 0, mode: "play" });
      return ok(undefined);
    },
    addToQueue: async (url) => {
      if (fails("add", url)) {
        return err(lmsDown);
      }
      apply({ ...player, urls: [...player.urls, url] });
      return ok(undefined);
    },
    insertNext: async (url) => {
      if (fails("insert", url)) {
        return err(lmsDown);
      }
      if (options.insertAddsNothing === true) {
        return ok(undefined);
      }
      const next = player.currentIndex + 1;
      apply({
        ...player,
        urls: [...player.urls.slice(0, next), url, ...player.urls.slice(next)],
      });
      return ok(undefined);
    },
    jumpToTrack: async (index) => {
      transportRecordedAtJump = lastUserTransportCommandAt() !== undefined;
      if (fails("jump", index)) {
        return err(lmsDown);
      }
      const opens = player.urls[index] !== options.unplayableUrl;
      apply({
        ...player,
        currentIndex: opens ? index : index + 1,
        mode: "play",
      });
      return ok(undefined);
    },
  };

  return {
    client,
    player: () => player,
    calls: () => calls,
    transportRecordedAtJump: () => transportRecordedAtJump,
  };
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

type QueueBody = {
  readonly tracks: readonly QueueTrack[];
  readonly radioModeActive: boolean;
  readonly radioBoundaryIndex: number | null;
};

describe("POST /api/queue/insert-and-play", () => {
  let server: FastifyInstance | undefined;

  const post = async (
    lms: FakeLms,
    payload?: Record<string, unknown>,
  ): Promise<{ readonly statusCode: number; readonly body: string }> => {
    server = Fastify();
    createQueueRoute(server, lms.client, createIo(), "test-player-id");
    const response = await server.inject({
      method: "POST",
      url: "/api/queue/insert-and-play",
      ...(payload === undefined ? {} : { payload }),
    });
    return { statusCode: response.statusCode, body: response.body };
  };

  const postOk = async (
    lms: FakeLms,
    trackUrls: readonly string[],
  ): Promise<QueueBody> => {
    const { statusCode, body } = await post(lms, { trackUrls });
    expect(statusCode).toBe(200);
    const projection: QueueBody = JSON.parse(body);
    return projection;
  };

  beforeEach(() => {
    emit.mockReset();
    resetRadioRuntimeState();
    resetUserTransportCommands();
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    resetRadioRuntimeState();
    resetUserTransportCommands();
  });

  describe("with a filled queue", () => {
    it.each([
      {
        name: "plays a single track from the middle of the queue",
        before: { urls: [C, A, B], currentIndex: 1, mode: "play" },
        trackUrls: [X],
        after: { urls: [C, A, X, B], currentIndex: 2, mode: "play" },
      },
      {
        name: "plays behind the last track",
        before: { urls: [C, A, B], currentIndex: 2, mode: "play" },
        trackUrls: [X],
        after: { urls: [C, A, B, X], currentIndex: 3, mode: "play" },
      },
      {
        name: "keeps the order of several tracks",
        before: { urls: [C, A, B], currentIndex: 0, mode: "play" },
        trackUrls: [Z, X, Y],
        after: { urls: [C, Z, X, Y, A, B], currentIndex: 1, mode: "play" },
      },
      {
        name: "starts a stopped player",
        before: { urls: [C, A], currentIndex: 0, mode: "stop" },
        trackUrls: [X, Y],
        after: { urls: [C, X, Y, A], currentIndex: 1, mode: "play" },
      },
      {
        name: "starts a paused player",
        before: { urls: [C, A], currentIndex: 1, mode: "pause" },
        trackUrls: [X],
        after: { urls: [C, A, X], currentIndex: 2, mode: "play" },
      },
      {
        name: "plays the inserted copy of a URL that is already queued before and after",
        before: { urls: [X, A, B, X], currentIndex: 1, mode: "play" },
        trackUrls: [X],
        after: { urls: [X, A, X, B, X], currentIndex: 2, mode: "play" },
      },
      {
        name: "plays the first copy of a URL that is requested twice",
        before: { urls: [A, B], currentIndex: 0, mode: "play" },
        trackUrls: [X, Y, X],
        after: { urls: [A, X, Y, X, B], currentIndex: 1, mode: "play" },
      },
      {
        name: "plays a new copy of the track that is already playing",
        before: { urls: [A, X, B], currentIndex: 1, mode: "play" },
        trackUrls: [X],
        after: { urls: [A, X, X, B], currentIndex: 2, mode: "play" },
      },
    ] as const)("$name", async ({ before, trackUrls, after }) => {
      const lms = createFakeLms(before);

      const body = await postOk(lms, trackUrls);

      expect(lms.player()).toEqual(after);
      expect(body.tracks.map((track) => track.url)).toEqual(after.urls);
      expect(body.tracks.findIndex((track) => track.isCurrent)).toBe(
        after.currentIndex,
      );
    });

    it("jumps by position in the shuffled play order LMS reports", async () => {
      const shuffledPlayOrder = [B, Z, A, C];
      const lms = createFakeLms({
        urls: shuffledPlayOrder,
        currentIndex: 2,
        mode: "play",
      });

      await postOk(lms, [X, Y]);

      expect(lms.calls()).toEqual([
        "getQueue",
        `insert ${Y}`,
        `insert ${X}`,
        "getQueue",
        "jump 3",
        "getQueue",
      ]);
      expect(lms.player()).toEqual({
        urls: [B, Z, A, X, Y, C],
        currentIndex: 3,
        mode: "play",
      });
    });

    it("finds the inserted track after LMS dropped a played one at its playlist limit", async () => {
      const lms = createFakeLms(
        { urls: [A, B, C, Z], currentIndex: 2, mode: "play" },
        { maxLength: 4 },
      );

      await postOk(lms, [X]);

      expect(lms.player()).toEqual({
        urls: [B, C, X, Z],
        currentIndex: 2,
        mode: "play",
      });
    });

    it("drops the last unplayed track at the playlist limit when none was played", async () => {
      const lms = createFakeLms(
        { urls: [A, B, C], currentIndex: 0, mode: "play" },
        { maxLength: 3 },
      );

      await postOk(lms, [X]);

      expect(lms.player()).toEqual({
        urls: [A, X, B],
        currentIndex: 1,
        mode: "play",
      });
    });

    it.each([
      {
        name: "played tracks make room",
        before: { urls: [A, B, C, Z], currentIndex: 1, mode: "play" },
        maxLength: 5,
        trackUrls: [Y, X],
        after: { urls: [B, Y, X, C, Z], currentIndex: 1, mode: "play" },
      },
      {
        name: "only unplayed tracks can make room",
        before: { urls: [A, B, C], currentIndex: 0, mode: "play" },
        maxLength: 4,
        trackUrls: [Z, X, Y],
        after: { urls: [A, Z, X, Y], currentIndex: 1, mode: "play" },
      },
    ] as const)(
      "keeps the order of several tracks at the playlist limit when $name",
      async ({ before, maxLength, trackUrls, after }) => {
        const lms = createFakeLms(before, { maxLength });

        await postOk(lms, trackUrls);

        expect(lms.player()).toEqual(after);
      },
    );

    it("keeps the group together when its first track fails to open and LMS moves on", async () => {
      const lms = createFakeLms(
        { urls: [A, B, C], currentIndex: 0, mode: "play" },
        { unplayableUrl: Z },
      );

      const body = await postOk(lms, [Z, X, Y]);

      expect(lms.player()).toEqual({
        urls: [A, Z, X, Y, B, C],
        currentIndex: 2,
        mode: "play",
      });
      expect(body.tracks.find((track) => track.isCurrent)?.url).toBe(X);
    });

    it("plays the chosen track when the user jumped on between insert and read", async () => {
      const lms = createFakeLms(
        { urls: [A, B, C], currentIndex: 0, mode: "play" },
        { betweenInsertAndRead: (player) => ({ ...player, currentIndex: 3 }) },
      );

      await postOk(lms, [X, Y]);

      expect(lms.player()).toEqual({
        urls: [A, X, Y, B, C],
        currentIndex: 1,
        mode: "play",
      });
    });

    it("plays the chosen track when another one was inserted directly behind the current", async () => {
      const lms = createFakeLms(
        { urls: [A, B], currentIndex: 0, mode: "play" },
        {
          betweenInsertAndRead: (player) => ({
            ...player,
            urls: [A, Z, ...player.urls.slice(1)],
          }),
        },
      );

      await postOk(lms, [X, Y]);

      expect(lms.player()).toEqual({
        urls: [A, Z, X, Y, B],
        currentIndex: 2,
        mode: "play",
      });
    });

    it("has the transport command on record before the jump", async () => {
      const lms = createFakeLms({ urls: [A], currentIndex: 0, mode: "play" });

      await postOk(lms, [X]);

      expect(lms.transportRecordedAtJump()).toBe(true);
      expect(lms.player()).toEqual({
        urls: [A, X],
        currentIndex: 1,
        mode: "play",
      });
    });

    it("trims the URLs before they reach LMS", async () => {
      const lms = createFakeLms({ urls: [A], currentIndex: 0, mode: "play" });

      await postOk(lms, [`  ${X} `]);

      expect(lms.player()).toEqual({
        urls: [A, X],
        currentIndex: 1,
        mode: "play",
      });
    });

    it("accepts 500 tracks and keeps their order", async () => {
      const trackUrls = Array.from(
        { length: 500 },
        (_, index) => `tidal://${(index * 7) % 500}.flc`,
      );
      const lms = createFakeLms({
        urls: [A, B],
        currentIndex: 0,
        mode: "play",
      });

      await postOk(lms, trackUrls);

      expect(lms.player()).toEqual({
        urls: [A, ...trackUrls, B],
        currentIndex: 1,
        mode: "play",
      });
    });

    it("emits the updated queue to the players room", async () => {
      const lms = createFakeLms({
        urls: [A, B],
        currentIndex: 0,
        mode: "play",
      });

      const body = await postOk(lms, [X]);

      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith(
        "player.queue.updated",
        expect.objectContaining({
          playerId: "test-player-id",
          tracks: body.tracks,
        }),
      );
    });
  });

  describe("with an empty queue", () => {
    const empty: Player = { urls: [], currentIndex: -1, mode: "stop" };

    it("plays the first track and adds the rest in order", async () => {
      const lms = createFakeLms(empty);

      const body = await postOk(lms, [Z, X, Y]);

      expect(lms.player()).toEqual({
        urls: [Z, X, Y],
        currentIndex: 0,
        mode: "play",
      });
      expect(lms.calls()).toEqual([
        "getQueue",
        `play ${Z}`,
        `add ${X}`,
        `add ${Y}`,
        "getQueue",
      ]);
      expect(body.tracks.map((track) => track.url)).toEqual([Z, X, Y]);
      expect(lastUserTransportCommandAt()).toBeDefined();
    });

    it("drops radio marks and contexts of the queue that is gone", async () => {
      recordRadioUrls([X]);
      setGenreRadioContext({ genreName: "Jazz", page: 2 });

      const body = await postOk(createFakeLms(empty), [X]);

      expect(body.radioBoundaryIndex).toBeNull();
      expect(getRadioQueueState().radioUrlCounts).toEqual({});
      expect(getRadioQueueState().genreRadioContext).toBeUndefined();
    });

    it("keeps radio marks and contexts when play fails", async () => {
      recordRadioUrls([B]);
      setGenreRadioContext({ genreName: "Jazz", page: 2 });
      const lms = createFakeLms(empty, { failure: { call: "play", nth: 1 } });

      const { statusCode } = await post(lms, { trackUrls: [X, Y] });

      expect(statusCode).toBe(503);
      expect(lms.player()).toEqual(empty);
      expect(getRadioQueueState().radioUrlCounts).toEqual({ [B]: 1 });
      expect(getRadioQueueState().genreRadioContext).toEqual({
        genreName: "Jazz",
        page: 2,
      });
    });

    it("answers 503 and keeps playing when a further track cannot be added", async () => {
      const lms = createFakeLms(empty, { failure: { call: "add", nth: 2 } });

      const { statusCode } = await post(lms, { trackUrls: [X, Y, Z] });

      expect(statusCode).toBe(503);
      expect(lms.player()).toEqual({
        urls: [X, Y],
        currentIndex: 0,
        mode: "play",
      });
    });
  });

  describe("with active radio", () => {
    const genreRadioContext = { genreName: "Jazz", page: 2 };

    beforeEach(() => {
      recordRadioUrls([B, C]);
      setRadioRecentArtists(["Artist B"]);
      setGenreRadioContext(genreRadioContext);
    });

    it.each([
      {
        name: "moves the boundary by one when the current track is before it",
        currentIndex: 0,
        urls: [A, X, Z, B, C],
        addedBy: ["user", "user", "user", "radio", "radio"],
        radioBoundaryIndex: 3,
      },
      {
        name: "keeps the boundary when the current track is inside the radio part",
        currentIndex: 2,
        urls: [A, Z, B, X, C],
        addedBy: ["user", "user", "radio", "user", "radio"],
        radioBoundaryIndex: 2,
      },
    ])("$name", async ({ currentIndex, urls, addedBy, radioBoundaryIndex }) => {
      const lms = createFakeLms({
        urls: [A, Z, B, C],
        currentIndex,
        mode: "play",
      });

      const body = await postOk(lms, [X]);

      expect(body.tracks.map((track) => track.url)).toEqual(urls);
      expect(body.tracks.find((track) => track.isCurrent)?.url).toBe(X);
      expect(body.tracks.map((track) => track.addedBy)).toEqual(addedBy);
      expect(body.radioBoundaryIndex).toBe(radioBoundaryIndex);
      expect(body.radioModeActive).toBe(true);
    });

    it("leaves marks, recent artists and context untouched", async () => {
      const before = getRadioQueueState();
      const lms = createFakeLms({
        urls: [A, B, C],
        currentIndex: 0,
        mode: "play",
      });

      await postOk(lms, [X, Y]);

      expect(lms.player()).toEqual({
        urls: [A, X, Y, B, C],
        currentIndex: 1,
        mode: "play",
      });
      const after = getRadioQueueState();
      expect(after.radioUrlCounts).toEqual({ [B]: 1, [C]: 1 });
      expect(after.recentArtists).toEqual(["Artist B"]);
      expect(after.genreRadioContext).toEqual(genreRadioContext);
      expect(after.marksGeneration).toBe(before.marksGeneration);
    });
  });

  describe("when LMS fails", () => {
    const before: Player = { urls: [A, B], currentIndex: 0, mode: "play" };

    it.each([
      {
        name: "reading the queue",
        failure: { call: "getQueue", nth: 1 },
        after: before,
        jumpSent: false,
      },
      {
        name: "the first insert",
        failure: { call: "insert", nth: 1 },
        after: before,
        jumpSent: false,
      },
      {
        name: "the last insert",
        failure: { call: "insert", nth: 3 },
        after: { urls: [A, Y, Z, B], currentIndex: 0, mode: "play" },
        jumpSent: false,
      },
      {
        name: "reading the queue after the inserts",
        failure: { call: "getQueue", nth: 2 },
        after: { urls: [A, X, Y, Z, B], currentIndex: 0, mode: "play" },
        jumpSent: false,
      },
      {
        name: "jumping to the first inserted track",
        failure: { call: "jump", nth: 1 },
        after: { urls: [A, X, Y, Z, B], currentIndex: 0, mode: "play" },
        jumpSent: true,
      },
    ])("answers 503 for $name", async ({ failure, after, jumpSent }) => {
      const lms = createFakeLms(before, { failure });

      const { statusCode, body } = await post(lms, { trackUrls: [X, Y, Z] });

      expect(statusCode).toBe(503);
      expect(JSON.parse(body)).toMatchObject({ error: "LMS_UNREACHABLE" });
      expect(lms.player()).toEqual(after);
      expect(lms.calls().some((call) => call.startsWith("jump"))).toBe(
        jumpSent,
      );
      expect(lastUserTransportCommandAt() !== undefined).toBe(jumpSent);
      expect(emit).not.toHaveBeenCalled();
    });

    it("answers 503 and leaves the playing track alone when the insert added nothing", async () => {
      const lms = createFakeLms(before, { insertAddsNothing: true });

      const { statusCode, body } = await post(lms, { trackUrls: [X, Y] });

      expect(statusCode).toBe(503);
      expect(JSON.parse(body)).toEqual(unexpectedQueueBody);
      expect(lms.calls()).toEqual([
        "getQueue",
        `insert ${Y}`,
        `insert ${X}`,
        "getQueue",
      ]);
      expect(lms.player()).toEqual(before);
      expect(lastUserTransportCommandAt()).toBeUndefined();
      expect(emit).not.toHaveBeenCalled();
    });

    it("answers 503 without inserting when the current track is beyond the read window", async () => {
      const longQueue: Player = {
        urls: Array.from({ length: 1001 }, (_, index) => `tidal://${index}`),
        currentIndex: QUEUE_READ_WINDOW,
        mode: "play",
      };
      const lms = createFakeLms(longQueue);

      const { statusCode, body } = await post(lms, { trackUrls: [X] });

      expect(statusCode).toBe(503);
      expect(JSON.parse(body)).toEqual(unexpectedQueueBody);
      expect(lms.calls()).toEqual(["getQueue"]);
      expect(lms.player()).toEqual(longQueue);
      expect(lastUserTransportCommandAt()).toBeUndefined();
      expect(emit).not.toHaveBeenCalled();
    });

    it("falls back to 204 when only the final queue read fails", async () => {
      const lms = createFakeLms(before, {
        failure: { call: "getQueue", nth: 3 },
      });

      const { statusCode, body } = await post(lms, { trackUrls: [X, Y] });

      expect(statusCode).toBe(204);
      expect(body).toBe("");
      expect(lms.player()).toEqual({
        urls: [A, X, Y, B],
        currentIndex: 1,
        mode: "play",
      });
      expect(emit).not.toHaveBeenCalled();
    });
  });

  it.each([
    { name: "an empty array", payload: { trackUrls: [] } },
    {
      name: "501 entries",
      payload: { trackUrls: Array.from({ length: 501 }, () => X) },
    },
    {
      name: "one bad protocol among valid URLs",
      payload: { trackUrls: [X, "ftp://music.example.com/a.flac"] },
    },
    { name: "a blank URL", payload: { trackUrls: ["   "] } },
    {
      name: "a URL above 2048 characters",
      payload: { trackUrls: [`tidal://${"a".repeat(2048)}`] },
    },
    { name: "a non-string entry", payload: { trackUrls: [42] } },
    { name: "a body without trackUrls", payload: {} },
    { name: "a missing body", payload: undefined },
  ])("answers 400 for $name without calling LMS", async ({ payload }) => {
    const lms = createFakeLms({ urls: [A], currentIndex: 0, mode: "play" });

    const { statusCode, body } = await post(lms, payload);

    expect(statusCode).toBe(400);
    expect(JSON.parse(body)).toEqual({
      message: "trackUrls must be an array of 1 to 500 valid track URLs",
      code: "INVALID_INPUT",
    });
    expect(lms.calls()).toEqual([]);
  });
});
