import { describe, expect, it } from "vitest";
import {
  parseCacheSnapshot,
  pruneEntries,
  restoreEntries,
  serializeCacheSnapshot,
  type CacheSnapshot,
  type PersistedEntry,
} from "./persistent-cache.js";

const NOW = 1_000_000;

const entry = <T>(
  key: string,
  expiresAt: number,
  value?: T,
): PersistedEntry<T> =>
  value === undefined ? [key, { expiresAt }] : [key, { value, expiresAt }];

const keysOf = (
  entries: readonly PersistedEntry<unknown>[],
): readonly string[] => entries.map(([key]) => key);

describe("pruneEntries", () => {
  it("drops entries expiring at or before now and keeps one ms later", () => {
    const entries = [
      entry("expired", NOW - 1, 1),
      entry("boundary", NOW, 2),
      entry("alive", NOW + 1, 3),
    ];

    expect(pruneEntries(entries, NOW, 10)).toEqual([
      entry("alive", NOW + 1, 3),
    ]);
  });

  it("keeps the last input entry for duplicate keys with equal expiry", () => {
    const entries = [
      entry("a", NOW + 500, "old copy"),
      entry("b", NOW + 100, "b"),
      entry("a", NOW + 500, "fresh copy"),
    ];

    expect(pruneEntries(entries, NOW, 10)).toEqual([
      entry("b", NOW + 100, "b"),
      entry("a", NOW + 500, "fresh copy"),
    ]);
  });

  it("keeps the maxEntries latest-expiring entries in ascending order", () => {
    const entries = [
      entry("mid", NOW + 300, 1),
      entry("latest", NOW + 900, 2),
      entry("oldest", NOW + 100, 3),
      entry("late", NOW + 700, 4),
      entry("early", NOW + 200, 5),
    ];

    const pruned = pruneEntries(entries, NOW, 3);

    expect(keysOf(pruned)).toEqual(["mid", "late", "latest"]);
    expect(pruned.map(([, e]) => e.expiresAt)).toEqual([
      NOW + 300,
      NOW + 700,
      NOW + 900,
    ]);
  });

  it("counts a deduped key once toward maxEntries", () => {
    const entries = [
      entry("a", NOW + 100, 1),
      entry("b", NOW + 50, 2),
      entry("a", NOW + 900, 3),
      entry("c", NOW + 10, 4),
    ];

    expect(keysOf(pruneEntries(entries, NOW, 2))).toEqual(["b", "a"]);
  });

  it("caps persisted entries at the hard limit to keep snapshots bounded", () => {
    const entries = Array.from({ length: 2003 }, (_, index) =>
      entry(`key-${String(index)}`, NOW + index + 1, index),
    );

    const pruned = pruneEntries(entries, NOW, Number.MAX_SAFE_INTEGER);

    expect(pruned).toHaveLength(2000);
    expect(pruned[0]?.[0]).toBe("key-3");
    expect(pruned.at(-1)?.[1].value).toBe(2002);
  });

  it("keeps the latest-expiring copy per key across 10 000 scrambled entries", () => {
    const keyCount = 5000;
    const rank = (index: number): number => (index * 7919) % keyCount;
    const stale = (index: number): PersistedEntry<string> =>
      entry(`key-${String(index)}`, NOW + 1 + rank(index), "stale");
    const fresh = (index: number): PersistedEntry<string> =>
      entry(`key-${String(index)}`, NOW + 10_000 + rank(index), "fresh");
    const entries = Array.from({ length: keyCount }, (_, index) =>
      index % 2 === 0
        ? [fresh(index), stale(index)]
        : [stale(index), fresh(index)],
    ).flat();
    const topRankIndices = Array.from({ length: keyCount }, (_, i) => i)
      .filter((index) => rank(index) >= keyCount - 3)
      .sort((a, b) => rank(a) - rank(b));

    const pruned = pruneEntries(entries, NOW, 3);

    expect(entries).toHaveLength(10_000);
    expect(topRankIndices).toHaveLength(3);
    expect(pruned).toEqual(topRankIndices.map(fresh));
    expect(pruned.map(([, e]) => e.expiresAt)).toEqual([
      NOW + 10_000 + 4997,
      NOW + 10_000 + 4998,
      NOW + 10_000 + 4999,
    ]);
    expect(new Set(keysOf(pruneEntries(entries, NOW, 2000))).size).toBe(2000);
  });

  it("returns nothing for a non-positive maxEntries", () => {
    expect(pruneEntries([entry("a", NOW + 1, 1)], NOW, 0)).toEqual([]);
  });

  it("keeps negative entries", () => {
    expect(pruneEntries([entry("neg", NOW + 1)], NOW, 5)).toEqual([
      ["neg", { expiresAt: NOW + 1 }],
    ]);
  });
});

describe("serializeCacheSnapshot / parseCacheSnapshot", () => {
  it("round-trips positive and negative entries", () => {
    const snapshot: CacheSnapshot = {
      artists: [
        entry("low", NOW + 10, { mbid: "m-1", name: "Low" }),
        entry("nobody", NOW + 20),
      ],
      tracks: [entry("t", NOW + 30, "x")],
    };

    const raw = serializeCacheSnapshot(snapshot);

    expect(JSON.parse(raw)).toMatchObject({ version: 1 });
    expect(parseCacheSnapshot(raw, NOW, 10)).toEqual({
      ok: true,
      value: snapshot,
    });
  });

  it("prunes every namespace while parsing", () => {
    const raw = serializeCacheSnapshot({
      a: [
        entry("gone", NOW, 1),
        entry("x", NOW + 5, 2),
        entry("y", NOW + 9, 3),
      ],
      b: [entry("z", NOW + 1, 4)],
    });

    const result = parseCacheSnapshot(raw, NOW, 1);

    expect(result).toEqual({
      ok: true,
      value: { a: [entry("y", NOW + 9, 3)], b: [entry("z", NOW + 1, 4)] },
    });
  });

  it("skips malformed entries without failing", () => {
    const raw = JSON.stringify({
      version: 1,
      namespaces: {
        artists: [
          ["ok", { value: 1, expiresAt: NOW + 10 }],
          ["no-expiry", { value: 1 }],
          ["bad-expiry", { value: 1, expiresAt: "soon" }],
          [42, { value: 1, expiresAt: NOW + 10 }],
          ["too", "many", "parts"],
          "not-a-tuple",
          null,
          ["null-entry", null],
        ],
      },
    });

    expect(parseCacheSnapshot(raw, NOW, 10)).toEqual({
      ok: true,
      value: { artists: [entry("ok", NOW + 10, 1)] },
    });
  });

  it("preserves an explicit null value as a positive entry", () => {
    const raw = JSON.stringify({
      version: 1,
      namespaces: { n: [["k", { value: null, expiresAt: NOW + 1 }]] },
    });

    expect(parseCacheSnapshot(raw, NOW, 10)).toEqual({
      ok: true,
      value: { n: [["k", { value: null, expiresAt: NOW + 1 }]] },
    });
  });

  it.each([
    ["invalid JSON", "{not json"],
    ["a non-object document", "[]"],
    ["a wrong version", JSON.stringify({ version: 2, namespaces: {} })],
    ["a missing version", JSON.stringify({ namespaces: {} })],
    ["missing namespaces", JSON.stringify({ version: 1 })],
    ["array namespaces", JSON.stringify({ version: 1, namespaces: [] })],
    [
      "a namespace that is not an array",
      JSON.stringify({ version: 1, namespaces: { a: {} } }),
    ],
  ])("returns an error for %s", (_label, raw) => {
    expect(parseCacheSnapshot(raw, NOW, 10).ok).toBe(false);
  });
});

describe("restoreEntries", () => {
  const isNumber = (value: unknown): value is number =>
    typeof value === "number";

  it("keeps negatives and entries passing the guard, drops the rest", () => {
    const entries: readonly PersistedEntry<unknown>[] = [
      entry("num", NOW + 1, 7),
      entry("str", NOW + 2, "seven"),
      entry("neg", NOW + 3),
      entry("nil", NOW + 4, null),
    ];

    expect(restoreEntries(entries, isNumber)).toEqual([
      entry("num", NOW + 1, 7),
      ["neg", { expiresAt: NOW + 3 }],
    ]);
  });
});
