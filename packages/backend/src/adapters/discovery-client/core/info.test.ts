import { describe, expect, it } from "vitest";

import type { MusicBrainzReleaseGroup } from "../../musicbrainz-client/index.js";

import {
  pickReleaseGroup,
  pickSitelink,
  toAlbumInfo,
  toArtistInfo,
  topGenres,
} from "./info.js";

describe("pickSitelink", () => {
  it("prefers the requested language", () => {
    expect(
      pickSitelink({ en: "Radiohead", de: "Radiohead (Band)" }, "de"),
    ).toEqual({ language: "de", title: "Radiohead (Band)" });
  });

  it("falls back to en when the requested language is missing", () => {
    expect(
      pickSitelink({ fr: "Radiohead (groupe)", en: "Radiohead" }, "de"),
    ).toEqual({ language: "en", title: "Radiohead" });
  });

  it("returns undefined when neither language is present", () => {
    expect(pickSitelink({ fr: "Radiohead (groupe)" }, "de")).toBeUndefined();
  });

  it("ignores an empty preferred title and falls back to en", () => {
    expect(pickSitelink({ de: "", en: "Radiohead" }, "de")).toEqual({
      language: "en",
      title: "Radiohead",
    });
  });

  it("returns undefined when all candidate titles are blank", () => {
    expect(pickSitelink({ de: "  ", en: "" }, "de")).toBeUndefined();
  });
});

describe("topGenres", () => {
  it("sorts by count descending with ties broken by name ascending", () => {
    expect(
      topGenres([
        { name: "jazz", count: 2 },
        { name: "rock", count: 7 },
        { name: "electronic", count: 4 },
        { name: "ambient", count: 4 },
      ]),
    ).toEqual(["rock", "ambient", "electronic", "jazz"]);
  });

  it("keeps the higher-count variant of a case-insensitive duplicate", () => {
    expect(
      topGenres([
        { name: "hip hop", count: 1 },
        { name: "soul", count: 3 },
        { name: "Hip Hop", count: 5 },
      ]),
    ).toEqual(["Hip Hop", "soul"]);
  });

  it("drops blank names", () => {
    expect(
      topGenres([
        { name: "", count: 9 },
        { name: "folk", count: 1 },
        { name: "   ", count: 8 },
        { name: "blues", count: 2 },
      ]),
    ).toEqual(["blues", "folk"]);
  });

  it("cuts off at the default limit of 5, keeping the highest counts", () => {
    expect(
      topGenres([
        { name: "a-low", count: 1 },
        { name: "f", count: 6 },
        { name: "b", count: 2 },
        { name: "e", count: 5 },
        { name: "c", count: 3 },
        { name: "d", count: 4 },
      ]),
    ).toEqual(["f", "e", "d", "c", "b"]);
  });

  it("applies a custom limit after sorting and tie-breaking", () => {
    expect(
      topGenres(
        [
          { name: "zydeco", count: 3 },
          { name: "pop", count: 1 },
          { name: "blues", count: 3 },
        ],
        1,
      ),
    ).toEqual(["blues"]);
  });

  it("returns an empty array for no genres", () => {
    expect(topGenres([])).toEqual([]);
  });
});

describe("toArtistInfo", () => {
  it("maps all fields with zeroed listener stats", () => {
    expect(
      toArtistInfo({
        name: "Radiohead",
        mbid: "a74b1b7f-71a5-4011-9441-d0b5e4122711",
        genres: [
          { name: "art rock", count: 2 },
          { name: "alternative rock", count: 9 },
        ],
        extract: "Radiohead are an English rock band.",
      }),
    ).toEqual({
      name: "Radiohead",
      mbid: "a74b1b7f-71a5-4011-9441-d0b5e4122711",
      listeners: 0,
      playcount: 0,
      tags: ["alternative rock", "art rock"],
      bio: "Radiohead are an English rock band.",
    });
  });

  it("uses an empty bio when extract is missing and omits an empty mbid", () => {
    const info = toArtistInfo({ name: "Unknown", mbid: "", genres: [] });
    expect(info).toEqual({
      name: "Unknown",
      listeners: 0,
      playcount: 0,
      tags: [],
      bio: "",
    });
    expect("mbid" in info).toBe(false);
  });

  it("omits mbid when undefined", () => {
    expect("mbid" in toArtistInfo({ name: "X", genres: [] })).toBe(false);
  });
});

describe("toAlbumInfo", () => {
  it("maps all fields with the extract as wiki", () => {
    expect(
      toAlbumInfo({
        name: "OK Computer",
        mbid: "b1392450-e666-3926-a536-22c65f834433",
        genres: [
          { name: "rock", count: 1 },
          { name: "Art Rock", count: 4 },
          { name: "art rock", count: 2 },
        ],
        extract: "OK Computer is the third studio album.",
      }),
    ).toEqual({
      name: "OK Computer",
      mbid: "b1392450-e666-3926-a536-22c65f834433",
      listeners: 0,
      playcount: 0,
      tags: ["Art Rock", "rock"],
      wiki: "OK Computer is the third studio album.",
    });
  });

  it("uses an empty wiki when extract is missing and omits an empty mbid", () => {
    const info = toAlbumInfo({ name: "Untitled", mbid: "", genres: [] });
    expect(info).toEqual({
      name: "Untitled",
      listeners: 0,
      playcount: 0,
      tags: [],
      wiki: "",
    });
    expect("mbid" in info).toBe(false);
  });
});

describe("pickReleaseGroup", () => {
  const group = (
    mbid: string,
    title: string,
    artist: string,
    score: number,
  ): MusicBrainzReleaseGroup => ({ mbid, title, artist, score });

  it("prefers the exact title match over higher-scored candidates", () => {
    expect(
      pickReleaseGroup("Radiohead", "OK Computer", [
        group("rg-high", "OK Computer OKNOTOK", "Radiohead", 100),
        group("rg-exact", "OK Computer", "Radiohead", 91),
        group("rg-other", "Kid A", "Radiohead", 95),
      ])?.mbid,
    ).toBe("rg-exact");
  });

  it("picks the highest-scored of several exact title matches", () => {
    expect(
      pickReleaseGroup("Radiohead", "OK Computer", [
        group("rg-low", "OK Computer", "Radiohead", 70),
        group("rg-best", "OK Computer", "Radiohead", 88),
        group("rg-mid", "OK Computer", "Radiohead", 80),
      ])?.mbid,
    ).toBe("rg-best");
  });

  it("ignores groups by a different artist even with score 100", () => {
    expect(
      pickReleaseGroup("Radiohead", "OK Computer", [
        group("rg-cover", "OK Computer", "Easy Star All-Stars", 100),
        group("rg-exact", "OK Computer", "Radiohead", 60),
      ])?.mbid,
    ).toBe("rg-exact");
  });

  it("returns undefined when only other artists match", () => {
    expect(
      pickReleaseGroup("Radiohead", "OK Computer", [
        group("rg-cover", "OK Computer", "Easy Star All-Stars", 100),
      ]),
    ).toBeUndefined();
  });

  it("falls back to the highest-scored confident candidate without exact title", () => {
    expect(
      pickReleaseGroup("Radiohead", "OK Computer", [
        group("rg-92", "OK Computer (Deluxe)", "Radiohead", 92),
        group("rg-95", "OK Computer OKNOTOK", "Radiohead", 95),
        group("rg-89", "OK Computer Live", "Radiohead", 89),
      ])?.mbid,
    ).toBe("rg-95");
  });

  it("accepts a fallback candidate at exactly score 90", () => {
    expect(
      pickReleaseGroup("Radiohead", "OK Computer", [
        group("rg-89", "OK Computer Live", "Radiohead", 89),
        group("rg-90", "OK Computer (Deluxe)", "Radiohead", 90),
      ])?.mbid,
    ).toBe("rg-90");
  });

  it("returns undefined when all non-exact candidates score below 90", () => {
    expect(
      pickReleaseGroup("Radiohead", "OK Computer", [
        group("rg-89", "OK Computer Live", "Radiohead", 89),
        group("rg-50", "Kid A", "Radiohead", 50),
      ]),
    ).toBeUndefined();
  });

  it("returns undefined for a blank artist or album", () => {
    const groups = [group("rg-any", "OK Computer", "Radiohead", 100)];
    expect(pickReleaseGroup("  ", "OK Computer", groups)).toBeUndefined();
    expect(pickReleaseGroup("Radiohead", " ", groups)).toBeUndefined();
  });

  it("matches across case, leading The, diacritics and ampersand", () => {
    expect(
      pickReleaseGroup("the beatles", "Sgt Pepper & Friends", [
        group("rg-other", "Abbey Road", "The Beatles", 99),
        group("rg-exact", "SGT PEPPER AND FRIENDS", "Beatles", 40),
      ])?.mbid,
    ).toBe("rg-exact");
    expect(
      pickReleaseGroup("Beyonce", "Lemonade", [
        group("rg-other", "Lemonade", "Beyonce Tribute", 100),
        group("rg-exact", "Lemonade", "Beyoncé", 30),
      ])?.mbid,
    ).toBe("rg-exact");
  });
});
