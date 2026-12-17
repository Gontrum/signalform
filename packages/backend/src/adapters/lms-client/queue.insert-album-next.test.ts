import { describe, expect, it, vi } from "vitest";
import { err, ok } from "@signalform/shared";
import { createQueueMethods, type QueueMethods } from "./queue.js";
import type { ExecuteDeps } from "./execute.js";
import type { LmsError } from "./types.js";

const createMethods = (
  executeCommand: ExecuteDeps["executeCommand"],
): QueueMethods =>
  createQueueMethods({
    executeCommand,
    executeCommandWithRetry: executeCommand,
    config: {
      host: "localhost",
      port: 9000,
      playerId: "00:00:00:00:00:00",
      timeout: 5000,
    },
  });

const networkError: LmsError = {
  type: "NetworkError",
  message: "ECONNREFUSED",
};

describe("insertAlbumNext", () => {
  it("sends the exact playlistcontrol insert command with the trimmed id", async () => {
    const executeCommand = vi.fn().mockResolvedValue(ok({ count: 12 }));

    const result = await createMethods(executeCommand).insertAlbumNext(" 92 ");

    expect(result).toEqual({ ok: true, value: undefined });
    expect(executeCommand.mock.calls).toEqual([
      [["playlistcontrol", "cmd:insert", "album_id:92"]],
    ]);
  });

  it.each(["", "   "])(
    "rejects the blank id %j without calling LMS",
    async (id) => {
      const executeCommand = vi.fn();

      const result = await createMethods(executeCommand).insertAlbumNext(id);

      expect(result).toEqual({
        ok: false,
        error: { type: "EmptyQueryError", message: "Album ID cannot be empty" },
      });
      expect(executeCommand).not.toHaveBeenCalled();
    },
  );

  it("propagates an LMS error", async () => {
    const executeCommand = vi.fn().mockResolvedValue(err(networkError));

    const result = await createMethods(executeCommand).insertAlbumNext("92");

    expect(result).toEqual({ ok: false, error: networkError });
  });
});

describe("insertTidalAlbumNext", () => {
  it("sends the exact tidal playlist insert command with item_id", async () => {
    const executeCommand = vi.fn().mockResolvedValue(ok({}));

    const result =
      await createMethods(executeCommand).insertTidalAlbumNext("6.0.1.0");

    expect(result).toEqual({ ok: true, value: undefined });
    expect(executeCommand.mock.calls).toEqual([
      [["tidal", "playlist", "insert", "item_id:6.0.1.0"]],
    ]);
  });

  it("propagates an LMS error", async () => {
    const executeCommand = vi.fn().mockResolvedValue(err(networkError));

    const result =
      await createMethods(executeCommand).insertTidalAlbumNext("4.0");

    expect(result).toEqual({ ok: false, error: networkError });
  });
});
