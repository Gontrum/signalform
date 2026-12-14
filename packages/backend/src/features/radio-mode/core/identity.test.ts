import { describe, expect, it } from "vitest";
import { dedupeByUrlKey } from "./identity.js";

describe("dedupeByUrlKey", () => {
  it("keeps the first item per URL key when duplicates are separated by other items", () => {
    const a = { url: "tidal://3.flc", artist: "First" };
    const b = { url: "file:///music/1.flac", artist: "Other" };
    const aPadded = { url: "  tidal://3.flc \n", artist: "Duplicate" };
    const c = { url: "qobuz://2.flac", artist: "Last" };

    const result = dedupeByUrlKey([a, b, aPadded, c]);

    expect(result).toHaveLength(3);
    expect(result[0]).toBe(a);
    expect(result[1]).toBe(b);
    expect(result[2]).toBe(c);
  });

  it("keeps the padded item when it comes before its trimmed twin", () => {
    const padded = { url: " tidal://3.flc " };
    const trimmed = { url: "tidal://3.flc" };

    const result = dedupeByUrlKey([padded, trimmed]);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe(padded);
  });

  it("treats URLs that differ only in case as distinct", () => {
    const lower = { url: "tidal://abc.flc" };
    const upper = { url: "tidal://ABC.flc" };

    expect(dedupeByUrlKey([upper, lower])).toEqual([upper, lower]);
  });

  it("drops items whose URL is empty or whitespace only", () => {
    const empty = { url: "" };
    const kept = { url: "tidal://9.flc" };
    const blank = { url: "   " };
    const alsoEmpty = { url: "" };

    const result = dedupeByUrlKey([empty, kept, blank, alsoEmpty]);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe(kept);
  });

  it("returns an empty list for empty input", () => {
    expect(dedupeByUrlKey([])).toEqual([]);
  });
});
