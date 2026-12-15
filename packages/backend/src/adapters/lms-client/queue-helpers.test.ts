import { describe, expect, it, vi } from "vitest";
import { err, ok } from "@signalform/shared";
import { createLmsClient, type LmsClient } from "./index.js";
import {
  addUrlsSequentially,
  insertUrlsBehindCurrent,
  removeIndexesSequentially,
} from "./queue-helpers.js";

const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;

const baseClient = (): LmsClient =>
  createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "player-1",
    timeout: 1000,
  });

const createClient = (
  removeFromQueue: LmsClient["removeFromQueue"],
): LmsClient => ({ ...baseClient(), removeFromQueue });

const createAddClient = (addToQueue: LmsClient["addToQueue"]): LmsClient => ({
  ...baseClient(),
  addToQueue,
});

describe("addUrlsSequentially", () => {
  it("adds every URL in the given order and reports the count", async () => {
    const addToQueue = vi
      .fn<LmsClient["addToQueue"]>()
      .mockResolvedValue(ok(undefined));

    const adds = await addUrlsSequentially(createAddClient(addToQueue), [
      "tidal://c.flc",
      "tidal://a.flc",
      "tidal://b.flc",
    ]);

    expect(addToQueue.mock.calls).toEqual([
      ["tidal://c.flc"],
      ["tidal://a.flc"],
      ["tidal://b.flc"],
    ]);
    expect(adds).toEqual({ addedCount: 3 });
  });

  it("stops at the first failure and reports the adds before it with the error", async () => {
    const addToQueue = vi
      .fn<LmsClient["addToQueue"]>()
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(err(lmsDown))
      .mockResolvedValue(ok(undefined));

    const adds = await addUrlsSequentially(createAddClient(addToQueue), [
      "tidal://1.flc",
      "tidal://2.flc",
      "tidal://3.flc",
      "tidal://4.flc",
    ]);

    expect(addToQueue).toHaveBeenCalledTimes(3);
    expect(adds).toEqual({ addedCount: 2, error: lmsDown });
  });

  it("leaves out the remaining URLs without an error once shouldContinue says no", async () => {
    const addToQueue = vi
      .fn<LmsClient["addToQueue"]>()
      .mockResolvedValue(ok(undefined));

    const adds = await addUrlsSequentially(
      createAddClient(addToQueue),
      ["tidal://1.flc", "tidal://2.flc", "tidal://3.flc"],
      () => addToQueue.mock.calls.length < 2,
    );

    expect(addToQueue.mock.calls).toEqual([
      ["tidal://1.flc"],
      ["tidal://2.flc"],
    ]);
    expect(adds).toEqual({ addedCount: 2 });
  });

  it("touches nothing for an empty URL list", async () => {
    const addToQueue = vi.fn<LmsClient["addToQueue"]>();

    const adds = await addUrlsSequentially(createAddClient(addToQueue), []);

    expect(addToQueue).not.toHaveBeenCalled();
    expect(adds).toEqual({ addedCount: 0 });
  });
});

describe("insertUrlsBehindCurrent", () => {
  it("inserts the last URL first", async () => {
    const insertNext = vi
      .fn<LmsClient["insertNext"]>()
      .mockResolvedValue(ok(undefined));

    const inserts = await insertUrlsBehindCurrent(
      { ...baseClient(), insertNext },
      ["tidal://c.flc", "tidal://a.flc", "tidal://b.flc"],
    );

    expect(insertNext.mock.calls).toEqual([
      ["tidal://b.flc"],
      ["tidal://a.flc"],
      ["tidal://c.flc"],
    ]);
    expect(inserts).toEqual({ addedCount: 3 });
  });

  it("stops at the first failure and reports the inserts before it with the error", async () => {
    const insertNext = vi
      .fn<LmsClient["insertNext"]>()
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(err(lmsDown))
      .mockResolvedValue(ok(undefined));

    const inserts = await insertUrlsBehindCurrent(
      { ...baseClient(), insertNext },
      ["tidal://1.flc", "tidal://2.flc", "tidal://3.flc"],
    );

    expect(insertNext.mock.calls).toEqual([
      ["tidal://3.flc"],
      ["tidal://2.flc"],
    ]);
    expect(inserts).toEqual({ addedCount: 1, error: lmsDown });
  });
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
