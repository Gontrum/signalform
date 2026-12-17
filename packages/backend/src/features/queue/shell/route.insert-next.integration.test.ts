import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { Server } from "socket.io";
import type { QueueTrack } from "@signalform/shared";
import { createLmsClient } from "../../../adapters/lms-client/index.js";
import type { TypedSocketIOServer } from "../../../infrastructure/websocket/index.js";
import {
  lastUserTransportCommandAt,
  resetUserTransportCommands,
} from "../../../infrastructure/transport-commands.js";
import { resetRadioRuntimeState } from "../../radio-mode/shell/radio-state.js";
import { createQueueRoute } from "./route.js";

const CURRENT = "tidal://current.flc";
const X = "tidal://x.flc";
const Y = "tidal://y.flc";
const Z = "tidal://z.flc";

type Command = readonly (string | number)[];

const emit = vi.fn();
const fetchMock = vi.fn<typeof fetch>();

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

const sentCommands = (): readonly Command[] =>
  fetchMock.mock.calls.map(([, init]) => {
    const body: { readonly params: readonly [string, Command] } = JSON.parse(
      String(init?.body),
    );
    return body.params[1];
  });

const sentMutations = (): readonly Command[] =>
  sentCommands().filter(([name]) => name !== "status");

const answerLms = (
  options: {
    readonly queue?: readonly string[];
    readonly failsFor?: (command: Command, mutated: boolean) => boolean;
  } = {},
): void => {
  const { queue = [CURRENT], failsFor = (): boolean => false } = options;
  fetchMock.mockImplementation((): Promise<Response> => {
    const command = sentCommands().at(-1) ?? [];
    if (failsFor(command, sentMutations().length > 0)) {
      return Promise.reject(new TypeError("fetch failed"));
    }
    const result =
      command[0] === "status"
        ? {
            playlist_cur_index: 0,
            playlist_loop: queue.map((url, id) => ({ id, title: url, url })),
          }
        : {};
    return Promise.resolve(
      new Response(JSON.stringify({ id: 1, result, error: null })),
    );
  });
};

describe("play next routes", () => {
  let server: FastifyInstance;

  const post = async (
    path: string,
    payload?: Record<string, unknown>,
  ): Promise<{ readonly statusCode: number; readonly body: string }> => {
    const response = await server.inject({
      method: "POST",
      url: path,
      ...(payload === undefined ? {} : { payload }),
    });
    return { statusCode: response.statusCode, body: response.body };
  };

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    emit.mockReset();
    resetRadioRuntimeState();
    resetUserTransportCommands();
    answerLms();
    server = Fastify();
    createQueueRoute(
      server,
      createLmsClient({
        host: "localhost",
        port: 9000,
        playerId: "test-player-id",
        timeout: 1000,
        retryBaseDelayMs: 0,
      }),
      createIo(),
      "test-player-id",
    );
  });

  afterEach(async () => {
    await server.close();
    vi.unstubAllGlobals();
    resetRadioRuntimeState();
    resetUserTransportCommands();
  });

  describe.each([
    {
      path: "/api/queue/insert-next",
      payload: { trackUrls: [X] },
      mutation: ["playlist", "insert", X],
    },
    {
      path: "/api/queue/insert-album-next",
      payload: { albumId: "92" },
      mutation: ["playlistcontrol", "cmd:insert", "album_id:92"],
    },
  ])("POST $path", ({ path, payload, mutation }) => {
    it("inserts without starting anything and emits the queue", async () => {
      const response = await post(path, payload);

      expect(response).toEqual({ statusCode: 204, body: "" });
      expect(sentMutations()).toEqual([mutation]);
      expect(lastUserTransportCommandAt()).toBeUndefined();
      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith(
        "player.queue.updated",
        expect.objectContaining({
          playerId: "test-player-id",
          tracks: [
            expect.objectContaining<Partial<QueueTrack>>({
              url: CURRENT,
              isCurrent: true,
            }),
          ],
        }),
      );
    });

    it("answers 503 and emits nothing when LMS rejects the insert", async () => {
      answerLms({ failsFor: ([name]) => name !== "status" });

      const { statusCode, body } = await post(path, payload);

      expect(statusCode).toBe(503);
      expect(JSON.parse(body)).toMatchObject({
        message:
          "Cannot connect to music server. Please check that Lyrion Music Server is running.",
      });
      expect(emit).not.toHaveBeenCalled();
    });

    it("answers 204 when the queue refresh fails after the insert", async () => {
      answerLms({
        failsFor: ([name], mutated) => name === "status" && mutated,
      });

      const response = await post(path, payload);

      expect(response).toEqual({ statusCode: 204, body: "" });
      expect(sentMutations()).toEqual([mutation]);
      expect(emit).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/queue/insert-next", () => {
    const path = "/api/queue/insert-next";

    it("sends the last track first so the given order plays", async () => {
      const { statusCode } = await post(path, { trackUrls: [Z, X, Y] });

      expect(statusCode).toBe(204);
      expect(sentMutations()).toEqual([
        ["playlist", "insert", Y],
        ["playlist", "insert", X],
        ["playlist", "insert", Z],
      ]);
    });

    it("appends in the given order when the queue is empty", async () => {
      answerLms({ queue: [] });

      const { statusCode } = await post(path, { trackUrls: [Z, X, Y] });

      expect(statusCode).toBe(204);
      expect(sentMutations()).toEqual([
        ["playlist", "add", Z],
        ["playlist", "add", X],
        ["playlist", "add", Y],
      ]);
    });

    it("answers 503 without inserting when the queue cannot be read", async () => {
      answerLms({ failsFor: ([name]) => name === "status" });

      const { statusCode } = await post(path, { trackUrls: [X] });

      expect(statusCode).toBe(503);
      expect(sentMutations()).toEqual([]);
    });

    it("accepts 500 tracks", async () => {
      const { statusCode } = await post(path, {
        trackUrls: Array.from({ length: 500 }, () => X),
      });

      expect(statusCode).toBe(204);
      expect(sentMutations()).toHaveLength(500);
    });

    it.each([
      { name: "a missing body", payload: undefined },
      { name: "an empty list", payload: { trackUrls: [] } },
      {
        name: "more than 500 tracks",
        payload: { trackUrls: Array.from({ length: 501 }, () => X) },
      },
      {
        name: "one unsupported protocol in the list",
        payload: { trackUrls: [X, "ftp://example.com/a.flac"] },
      },
    ])("answers 400 for $name", async ({ payload }) => {
      const { statusCode, body } = await post(path, payload);

      expect(statusCode).toBe(400);
      expect(JSON.parse(body)).toEqual({
        message: "trackUrls must be an array of 1 to 500 valid track URLs",
        code: "INVALID_INPUT",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/queue/insert-album-next", () => {
    const path = "/api/queue/insert-album-next";

    it("uses the Tidal command for a Tidal album id", async () => {
      const { statusCode } = await post(path, { albumId: " 6.0.1.0 " });

      expect(statusCode).toBe(204);
      expect(sentMutations()).toEqual([
        ["tidal", "playlist", "insert", "item_id:6.0.1.0"],
      ]);
    });

    it.each([
      { name: "a missing body", payload: undefined },
      { name: "a missing albumId", payload: {} },
      { name: "a blank albumId", payload: { albumId: "   " } },
      { name: "a numeric albumId", payload: { albumId: 92 } },
    ])("answers 400 for $name", async ({ payload }) => {
      const { statusCode, body } = await post(path, payload);

      expect(statusCode).toBe(400);
      expect(JSON.parse(body)).toEqual({
        message: "albumId is required",
        code: "INVALID_INPUT",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
