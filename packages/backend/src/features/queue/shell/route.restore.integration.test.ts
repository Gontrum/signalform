import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { err, ok, type QueueTrack, type Result } from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
  type LmsError,
} from "../../../adapters/lms-client/index.js";
import {
  lastUserTransportCommandAt,
  resetUserTransportCommands,
} from "../../../infrastructure/transport-commands.js";
import {
  getRadioQueueState,
  recordRadioUrls,
  resetRadioRuntimeState,
} from "../../radio-mode/shell/radio-state.js";
import { createQueueRoute } from "./route.js";

const A = "tidal://a.flc";
const B = "tidal://b.flc";
const C = "tidal://c.flc";
const R = "tidal://radio.flc";
const X = "tidal://x.flc";

const lmsDown: LmsError = { type: "NetworkError", message: "ECONNREFUSED" };

type FakeLms = {
  readonly client: LmsClient;
  readonly urls: () => readonly string[];
  readonly calls: () => readonly string[];
};

const toTrack = (url: string, index: number): QueueTrack => ({
  id: String(index),
  position: index + 1,
  title: url,
  artist: "Artist",
  album: "Album",
  duration: 200,
  isCurrent: index === 0,
  url,
});

const createFakeLms = (
  initialUrls: readonly string[],
  options: {
    readonly failingCall?: number;
    readonly radioAppends?: readonly string[];
    readonly storeAs?: string;
  } = {},
): FakeLms => {
  let urls = initialUrls;
  let calls: readonly string[] = [];

  const answer = <T>(call: string, run: () => T): Result<T, LmsError> => {
    calls = [...calls, call];
    return calls.length === options.failingCall ? err(lmsDown) : ok(run());
  };

  return {
    client: {
      ...createLmsClient({
        host: "localhost",
        port: 9000,
        playerId: "test-player-id",
        timeout: 1000,
        retryBaseDelayMs: 0,
      }),
      getQueue: async () => answer("getQueue", () => urls.map(toTrack)),
      addToQueue: async (url) =>
        answer(`add ${url}`, () => {
          urls = [
            ...urls,
            options.storeAs ?? url,
            ...(options.radioAppends ?? []),
          ];
        }),
      moveQueueTrack: async (from, to) =>
        answer(`move ${from} ${to}`, () => {
          const rest = urls.filter((_, index) => index !== from);
          urls = [
            ...rest.slice(0, to),
            ...urls.slice(from, from + 1),
            ...rest.slice(to),
          ];
        }),
    },
    urls: () => urls,
    calls: () => calls,
  };
};

type QueueBody = {
  readonly tracks: readonly QueueTrack[];
  readonly radioModeActive: boolean;
  readonly radioBoundaryIndex: number | null;
};

describe("POST /api/queue/restore", () => {
  const emit = vi.fn();
  let server: FastifyInstance | undefined;
  let logLines: readonly string[] = [];

  const post = async (
    lms: FakeLms,
    payload?: Record<string, unknown>,
  ): Promise<{ readonly statusCode: number; readonly body: string }> => {
    const io = new Server();
    const room = io.to("test-room");
    vi.spyOn(room, "emit").mockImplementation((event, ...args) => {
      emit(event, ...args);
      return true;
    });
    vi.spyOn(io, "to").mockReturnValue(room);
    server = Fastify({
      logger: {
        level: "warn",
        stream: {
          write: (line: string): void => {
            logLines = [...logLines, line];
          },
        },
      },
    });
    createQueueRoute(server, lms.client, io, "test-player-id");
    const { statusCode, body } = await server.inject({
      method: "POST",
      url: "/api/queue/restore",
      ...(payload === undefined ? {} : { payload }),
    });
    return { statusCode, body };
  };

  const postOk = async (
    lms: FakeLms,
    trackUrl: string,
    trackIndex: number,
  ): Promise<QueueBody> => {
    const { statusCode, body } = await post(lms, { trackUrl, trackIndex });
    expect(statusCode).toBe(200);
    const projection: QueueBody = JSON.parse(body);
    return projection;
  };

  const warnings = (): readonly unknown[] =>
    logLines.map((line): unknown => JSON.parse(line));

  beforeEach(() => {
    emit.mockReset();
    logLines = [];
    resetRadioRuntimeState();
    resetUserTransportCommands();
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    resetRadioRuntimeState();
    resetUserTransportCommands();
  });

  it("moves the appended copy, not an earlier one or a radio track behind it", async () => {
    const lms = createFakeLms([X, A, B, C], { radioAppends: [R] });

    const body = await postOk(lms, X, 2);

    expect(lms.calls()).toEqual([
      `add ${X}`,
      "getQueue",
      "move 4 2",
      "getQueue",
    ]);
    expect(lms.urls()).toEqual([X, A, X, B, C, R]);
    expect(body.tracks.map((track) => track.url)).toEqual(lms.urls());
    expect(body.radioModeActive).toBe(true);
    expect(body.radioBoundaryIndex).toBeNull();
    expect(warnings()).toEqual([]);
  });

  it("restores the first track of the queue", async () => {
    const lms = createFakeLms([A, B]);

    await postOk(lms, X, 0);

    expect(lms.calls()).toContain("move 2 0");
    expect(lms.urls()).toEqual([X, A, B]);
  });

  it("moves a file track whose URL LMS re-encoded", async () => {
    const encoded = "file:///music/Bj%C3%B6rk.flac";
    const lms = createFakeLms([A, B], { storeAs: encoded });

    await postOk(lms, "file:///music/Björk.flac", 1);

    expect(lms.urls()).toEqual([A, encoded, B]);
  });

  it("moves a re-encoded file track with a radio track appended behind it", async () => {
    const encoded = "file:///music/Bj%C3%B6rk.flac";
    const lms = createFakeLms([A, B, C], {
      storeAs: encoded,
      radioAppends: [R],
    });

    await postOk(lms, "file:///music/Bj\u00f6rk.flac", 1);

    expect(lms.calls()).toContain("move 3 1");
    expect(lms.urls()).toEqual([A, encoded, B, C, R]);
    expect(warnings()).toEqual([]);
  });

  it("trims the URL before it reaches LMS", async () => {
    const lms = createFakeLms([A, B]);

    await postOk(lms, `  ${X} `, 1);

    expect(lms.urls()).toEqual([A, X, B]);
  });

  it.each([
    { name: "is the end", before: [A, B], trackIndex: 2 },
    { name: "is beyond the end", before: [A, B], trackIndex: 9999 },
    { name: "is the start of an empty queue", before: [], trackIndex: 0 },
  ])("does not move when the target $name", async ({ before, trackIndex }) => {
    const lms = createFakeLms(before);

    await postOk(lms, X, trackIndex);

    expect(lms.calls()).toEqual([`add ${X}`, "getQueue", "getQueue"]);
    expect(lms.urls()).toEqual([...before, X]);
    expect(warnings()).toEqual([]);
  });

  it("emits the restored queue once and records no transport command", async () => {
    const body = await postOk(createFakeLms([A, B]), X, 1);

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(
      "player.queue.updated",
      expect.objectContaining({
        playerId: "test-player-id",
        tracks: body.tracks,
      }),
    );
    expect(lastUserTransportCommandAt()).toBeUndefined();
  });

  it("restores a former radio track as a user track and keeps the radio marks", async () => {
    recordRadioUrls([B, C]);
    const generation = getRadioQueueState().marksGeneration;
    const lms = createFakeLms([A, B, C]);

    const body = await postOk(lms, X, 2);

    expect(body.tracks.map(({ url, addedBy }) => [url, addedBy])).toEqual([
      [A, "user"],
      [B, "radio"],
      [X, "user"],
      [C, "radio"],
    ]);
    expect(body.radioBoundaryIndex).toBe(1);
    expect(getRadioQueueState().radioUrlCounts).toEqual({ [B]: 1, [C]: 1 });
    expect(getRadioQueueState().marksGeneration).toBe(generation);
  });

  it.each([
    { name: "no body", payload: undefined },
    { name: "a missing trackUrl", payload: { trackIndex: 1 } },
    { name: "a blank trackUrl", payload: { trackUrl: "  ", trackIndex: 1 } },
    {
      name: "an unknown protocol",
      payload: { trackUrl: "ftp://x.flac", trackIndex: 1 },
    },
    {
      name: "a trackUrl that is too long",
      payload: { trackUrl: `tidal://${"x".repeat(2041)}`, trackIndex: 1 },
    },
    { name: "a missing trackIndex", payload: { trackUrl: X } },
    {
      name: "a trackIndex that is a string",
      payload: { trackUrl: X, trackIndex: "1" },
    },
    {
      name: "a negative trackIndex",
      payload: { trackUrl: X, trackIndex: -1 },
    },
    {
      name: "a fractional trackIndex",
      payload: { trackUrl: X, trackIndex: 1.5 },
    },
    {
      name: "a trackIndex above the limit",
      payload: { trackUrl: X, trackIndex: 10000 },
    },
  ])("answers 400 without calling LMS for $name", async ({ payload }) => {
    const lms = createFakeLms([A, B]);

    const { statusCode, body } = await post(lms, payload);

    expect(statusCode).toBe(400);
    expect(JSON.parse(body)).toMatchObject({ code: "INVALID_INPUT" });
    expect(lms.calls()).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
  });

  it("answers 503 and stops when the append fails", async () => {
    const lms = createFakeLms([A, B], { failingCall: 1 });

    const { statusCode, body } = await post(lms, {
      trackUrl: X,
      trackIndex: 1,
    });

    expect(statusCode).toBe(503);
    expect(JSON.parse(body)).toMatchObject({ error: "LMS_UNREACHABLE" });
    expect(lms.calls()).toEqual([`add ${X}`]);
    expect(lms.urls()).toEqual([A, B]);
    expect(emit).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "the queue read after the append fails",
      options: { failingCall: 2 },
      step: "read queue after append",
      calls: [`add ${X}`, "getQueue", "getQueue"],
      urls: [A, B, X],
    },
    {
      name: "the appended track is not found",
      options: { storeAs: C },
      step: "find appended track",
      calls: [`add ${X}`, "getQueue", "getQueue"],
      urls: [A, B, C],
    },
    {
      name: "the move fails",
      options: { failingCall: 3 },
      step: "move track",
      calls: [`add ${X}`, "getQueue", "move 2 1", "getQueue"],
      urls: [A, B, X],
    },
  ])(
    "succeeds with the track at the end and logs the step when $name",
    async ({ options, step, calls, urls }) => {
      const lms = createFakeLms([A, B], options);

      const body = await postOk(lms, X, 1);

      expect(lms.calls()).toEqual(calls);
      expect(body.tracks.map((track) => track.url)).toEqual(urls);
      expect(emit).toHaveBeenCalledTimes(1);
      expect(warnings()).toEqual([
        expect.objectContaining({
          event: "queue_restore_position_failed",
          step,
          trackIndex: 1,
        }),
      ]);
    },
  );

  it("falls back to 204 and names the mutation when only the final read fails", async () => {
    const lms = createFakeLms([A, B], { failingCall: 4 });

    const { statusCode, body } = await post(lms, {
      trackUrl: X,
      trackIndex: 1,
    });

    expect(statusCode).toBe(204);
    expect(body).toBe("");
    expect(lms.urls()).toEqual([A, X, B]);
    expect(emit).not.toHaveBeenCalled();
    expect(warnings()).toEqual([
      expect.objectContaining({
        event: "queue_refresh_failed",
        mutation: "restore",
      }),
    ]);
  });
});
