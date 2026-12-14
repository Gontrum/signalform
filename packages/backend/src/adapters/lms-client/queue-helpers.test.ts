import { describe, expect, it, vi } from "vitest";
import { err, ok } from "@signalform/shared";
import { createLmsClient, type LmsClient } from "./index.js";
import { removeIndexesSequentially } from "./queue-helpers.js";

const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;

const createClient = (
  removeFromQueue: LmsClient["removeFromQueue"],
): LmsClient => ({
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "player-1",
    timeout: 1000,
  }),
  removeFromQueue,
});

describe("removeIndexesSequentially", () => {
  it("removes every index in the given order and reports their 1-based positions", async () => {
    const removeFromQueue = vi
      .fn<LmsClient["removeFromQueue"]>()
      .mockResolvedValue(ok(undefined));

    const removal = await removeIndexesSequentially(
      createClient(removeFromQueue),
      [7, 2, 4],
    );

    expect(removeFromQueue.mock.calls).toEqual([[7], [2], [4]]);
    expect(removal).toEqual({ removedPositions: [8, 3, 5] });
  });

  it("stops at the first failure and reports exactly the positions removed before it", async () => {
    const removeFromQueue = vi
      .fn<LmsClient["removeFromQueue"]>()
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(err(lmsDown))
      .mockResolvedValue(ok(undefined));

    const removal = await removeIndexesSequentially(
      createClient(removeFromQueue),
      [9, 6, 3, 1],
    );

    expect(removeFromQueue.mock.calls).toEqual([[9], [6], [3]]);
    expect(removal).toEqual({ removedPositions: [10, 7], error: lmsDown });
  });

  it("reports no position when the first removal fails", async () => {
    const removeFromQueue = vi
      .fn<LmsClient["removeFromQueue"]>()
      .mockResolvedValue(err(lmsDown));

    const removal = await removeIndexesSequentially(
      createClient(removeFromQueue),
      [5, 1],
    );

    expect(removeFromQueue).toHaveBeenCalledTimes(1);
    expect(removal).toEqual({ removedPositions: [], error: lmsDown });
  });

  it("touches nothing for an empty index list", async () => {
    const removeFromQueue = vi.fn<LmsClient["removeFromQueue"]>();

    const removal = await removeIndexesSequentially(
      createClient(removeFromQueue),
      [],
    );

    expect(removeFromQueue).not.toHaveBeenCalled();
    expect(removal).toEqual({ removedPositions: [] });
  });
});
