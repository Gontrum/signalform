import { describe, expect, it } from "vitest";

import {
  normalizeName,
  pickBestMatch,
  positionToMatch,
  rankAlbumsByFans,
  scoresToMatches,
} from "./normalize.js";

describe("scoresToMatches", () => {
  it("divides by the max score and keeps input order", () => {
    expect(scoresToMatches([1242, 11156, 10587])).toEqual([0.111, 1, 0.949]);
  });

  it("returns an empty array for no scores", () => {
    expect(scoresToMatches([])).toEqual([]);
  });

  it("returns 0 for every entry when the max is not positive", () => {
    expect(scoresToMatches([0, -5, 0])).toEqual([0, 0, 0]);
  });

  it("maps non-finite entries to 0 and ignores them for the max", () => {
    expect(scoresToMatches([50, Number.NaN, 200, Infinity])).toEqual([
      0.25, 0, 1, 0,
    ]);
  });

  it("clamps negative scores to 0 when others are positive", () => {
    expect(scoresToMatches([-10, 40])).toEqual([0, 1]);
  });
});

describe("positionToMatch", () => {
  it("computes 1 - index/total rounded to 3 decimals", () => {
    expect(positionToMatch(0, 3)).toBe(1);
    expect(positionToMatch(1, 3)).toBe(0.667);
    expect(positionToMatch(2, 3)).toBe(0.333);
  });

  it("returns 0 when total is not positive", () => {
    expect(positionToMatch(0, 0)).toBe(0);
    expect(positionToMatch(1, -4)).toBe(0);
  });

  it("clamps out-of-range indices to [0, 1]", () => {
    expect(positionToMatch(5, 3)).toBe(0);
    expect(positionToMatch(-2, 4)).toBe(1);
  });
});

describe("normalizeName", () => {
  it("treats AC/DC and ACDC as equal", () => {
    expect(normalizeName("AC/DC")).toBe("acdc");
    expect(normalizeName("ACDC")).toBe("acdc");
  });

  it("strips diacritics", () => {
    expect(normalizeName("Beyoncé")).toBe(normalizeName("Beyonce"));
    expect(normalizeName("Beyoncé")).toBe("beyonce");
  });

  it("drops a leading 'the'", () => {
    expect(normalizeName("The Beatles")).toBe("beatles");
    expect(normalizeName("Beatles")).toBe("beatles");
  });

  it("replaces & with and and collapses whitespace", () => {
    expect(normalizeName("  Simon   &  Garfunkel ")).toBe(
      "simon and garfunkel",
    );
    expect(normalizeName("Simon and Garfunkel")).toBe("simon and garfunkel");
  });

  it("keeps non-Latin letters", () => {
    expect(normalizeName("Кино!")).toBe("кино");
    expect(normalizeName("宇多田ヒカル")).toBe("宇多田ヒカル");
    expect(normalizeName("ガゼット")).toBe("ガゼット");
  });
});

describe("pickBestMatch", () => {
  it("prefers an exact normalized name over an earlier high-score candidate", () => {
    const candidates = [
      { id: "wrong", name: "Beatles Revival Band", score: 100 },
      { id: "right", name: "Beatles", score: 70 },
    ];
    expect(pickBestMatch("The Beatles", candidates)?.id).toBe("right");
  });

  it("falls back to the first candidate scoring at least 90", () => {
    const candidates = [
      { id: "low", name: "Other", score: 89 },
      { id: "high", name: "Prince & The Revolution", score: 92 },
      { id: "higher", name: "Prince Buster", score: 98 },
    ];
    expect(pickBestMatch("Prince", candidates)?.id).toBe("high");
  });

  it("returns undefined when all non-matching scores are below 90", () => {
    expect(
      pickBestMatch("Prince", [
        { name: "Princess", score: 89 },
        { name: "Prince Buster", score: 50 },
      ]),
    ).toBeUndefined();
  });

  it("returns undefined for scoreless non-matching candidates", () => {
    expect(
      pickBestMatch("Prince", [
        { name: "Princess" },
        { name: "Prince Buster" },
      ]),
    ).toBeUndefined();
  });

  it("returns undefined for no candidates", () => {
    expect(pickBestMatch("Prince", [])).toBeUndefined();
  });

  it("does not exact-match a punctuation-only query to another punctuation-only name", () => {
    expect(pickBestMatch("!!!", [{ name: "???" }])).toBeUndefined();
  });

  it("still takes a confident score for a punctuation-only query", () => {
    expect(
      pickBestMatch("!!!", [
        { id: "empty", name: "???" },
        { id: "scored", name: "...", score: 95 },
      ])?.id,
    ).toBe("scored");
  });
});

describe("rankAlbumsByFans", () => {
  const albums = [
    { id: "a1", title: "Low Album", fans: 100, recordType: "album" },
    { id: "s1", title: "Hit Single", fans: 9000, recordType: "single" },
    { id: "d1", title: "Big Album", fans: 3000, recordType: "album" },
    { id: "c1", title: "Greatest Hits", fans: 8000, recordType: "compile" },
    { id: "e1", title: "Some EP", fans: 1500, recordType: "ep" },
    { id: "d2", title: "Big Album!", fans: 5000, recordType: "album" },
    { id: "d3", title: "big album", fans: 200, recordType: "album" },
  ];

  it("drops singles and compilations, dedupes editions, sorts by fans", () => {
    const ranked = rankAlbumsByFans(albums);
    expect(ranked.map((album) => album.id)).toEqual(["d2", "e1", "a1"]);
    expect(ranked.map((album) => album.fans)).toEqual([5000, 1500, 100]);
  });

  it("keeps input order for equal fans", () => {
    const ranked = rankAlbumsByFans([
      { id: "x", title: "X", fans: 10, recordType: "album" },
      { id: "y", title: "Y", fans: 50, recordType: "EP" },
      { id: "z", title: "Z", fans: 10, recordType: "album" },
    ]);
    expect(ranked.map((album) => album.id)).toEqual(["y", "x", "z"]);
  });

  it("keeps the first of duplicate editions with equal fans", () => {
    const ranked = rankAlbumsByFans([
      { id: "first", title: "Same", fans: 10, recordType: "album" },
      { id: "second", title: "Same", fans: 10, recordType: "album" },
    ]);
    expect(ranked.map((album) => album.id)).toEqual(["first"]);
  });

  it("returns an empty array for no albums", () => {
    expect(rankAlbumsByFans([])).toEqual([]);
  });
});
