import { describe, expect, it } from "vitest";
import type { LbRecordingMetadata } from "../../listenbrainz-client/index.js";
import {
  artistUrl,
  periodToLbRange,
  recordingUrl,
  toRecommendedTracks,
  toUserLovedTracks,
  toUserRecentTracks,
  toUserTopArtists,
  toUserTopTracks,
} from "./user-stats.js";

describe("periodToLbRange", () => {
  it("maps 7day to week", () => {
    expect(periodToLbRange("7day")).toBe("week");
  });

  it("maps 1month to month", () => {
    expect(periodToLbRange("1month")).toBe("month");
  });

  it("maps 3month to quarter", () => {
    expect(periodToLbRange("3month")).toBe("quarter");
  });

  it("maps 6month to half_yearly", () => {
    expect(periodToLbRange("6month")).toBe("half_yearly");
  });

  it("maps 12month to year", () => {
    expect(periodToLbRange("12month")).toBe("year");
  });

  it("maps overall to all_time", () => {
    expect(periodToLbRange("overall")).toBe("all_time");
  });

  it("maps an undefined period to all_time", () => {
    expect(periodToLbRange(undefined)).toBe("all_time");
  });
});

describe("artistUrl", () => {
  it("links to the MusicBrainz artist page when an mbid is present", () => {
    expect(artistUrl("Björk", "a-1")).toBe(
      "https://musicbrainz.org/artist/a-1",
    );
  });

  it("falls back to a ListenBrainz artist search for a missing or empty mbid", () => {
    const expected =
      "https://listenbrainz.org/search/?search_term=Bj%C3%B6rk%20%26%20Co&search_type=artist";
    expect(artistUrl("Björk & Co")).toBe(expected);
    expect(artistUrl("Björk & Co", "")).toBe(expected);
  });
});

describe("recordingUrl", () => {
  it("links to the MusicBrainz recording page when an mbid is present", () => {
    expect(recordingUrl("Air", "Alpha", "r-1")).toBe(
      "https://musicbrainz.org/recording/r-1",
    );
  });

  it("falls back to a ListenBrainz track search of artist and title", () => {
    expect(recordingUrl("Air", "La Femme d'Argent")).toBe(
      "https://listenbrainz.org/search/?search_term=Air%20La%20Femme%20d'Argent&search_type=track",
    );
  });
});

describe("toUserTopArtists", () => {
  it("returns [] for empty input", () => {
    expect(toUserTopArtists([])).toEqual([]);
  });

  it("sorts by listen count desc and maps playcount, mbid and url", () => {
    const result = toUserTopArtists([
      { name: "Low", mbid: "m-low", listenCount: 3 },
      { name: "High", listenCount: 42 },
      { name: "Mid", mbid: "m-mid", listenCount: 17 },
    ]);
    expect(result).toEqual([
      {
        name: "High",
        mbid: undefined,
        playcount: 42,
        url: "https://listenbrainz.org/search/?search_term=High&search_type=artist",
      },
      {
        name: "Mid",
        mbid: "m-mid",
        playcount: 17,
        url: "https://musicbrainz.org/artist/m-mid",
      },
      {
        name: "Low",
        mbid: "m-low",
        playcount: 3,
        url: "https://musicbrainz.org/artist/m-low",
      },
    ]);
  });
});

describe("toUserTopTracks", () => {
  it("returns [] for empty input", () => {
    expect(toUserTopTracks([])).toEqual([]);
  });

  it("sorts by listen count desc and maps playcount, mbid and url", () => {
    const result = toUserTopTracks([
      { name: "B", artist: "X", mbid: "r-b", listenCount: 5, album: "Al" },
      { name: "A", artist: "Y", listenCount: 9 },
      { name: "C", artist: "Z", mbid: "r-c", listenCount: 7 },
    ]);
    expect(result).toEqual([
      {
        name: "A",
        artist: "Y",
        mbid: undefined,
        playcount: 9,
        url: "https://listenbrainz.org/search/?search_term=Y%20A&search_type=track",
      },
      {
        name: "C",
        artist: "Z",
        mbid: "r-c",
        playcount: 7,
        url: "https://musicbrainz.org/recording/r-c",
      },
      {
        name: "B",
        artist: "X",
        mbid: "r-b",
        playcount: 5,
        url: "https://musicbrainz.org/recording/r-b",
      },
    ]);
  });
});

describe("toUserRecentTracks", () => {
  it("returns [] for empty input", () => {
    expect(toUserRecentTracks([])).toEqual([]);
  });

  it("keeps the delivered order even when timestamps are not monotonic", () => {
    const result = toUserRecentTracks([
      { listenedAt: 100, artist: "A", track: "One", recordingMbid: "r-1" },
      { listenedAt: 300, artist: "B", track: "Two" },
      { listenedAt: 200, artist: "C", track: "Three", album: "Al" },
    ]);
    expect(result).toEqual([
      {
        name: "One",
        artist: "A",
        url: "https://musicbrainz.org/recording/r-1",
      },
      {
        name: "Two",
        artist: "B",
        url: "https://listenbrainz.org/search/?search_term=B%20Two&search_type=track",
      },
      {
        name: "Three",
        artist: "C",
        url: "https://listenbrainz.org/search/?search_term=C%20Three&search_type=track",
      },
    ]);
  });
});

describe("toUserLovedTracks", () => {
  it("returns [] for empty input", () => {
    expect(toUserLovedTracks([])).toEqual([]);
  });

  it("uses the recording mbid as mbid and url, falling back to search", () => {
    const result = toUserLovedTracks([
      {
        artist: "A",
        track: "One",
        recordingMbid: "r-1",
        recordingMsid: "msid-1",
        lovedAt: 5,
      },
      { artist: "B", track: "Two", recordingMsid: "msid-2" },
    ]);
    expect(result).toEqual([
      {
        name: "One",
        artist: "A",
        mbid: "r-1",
        url: "https://musicbrainz.org/recording/r-1",
      },
      {
        name: "Two",
        artist: "B",
        mbid: undefined,
        url: "https://listenbrainz.org/search/?search_term=B%20Two&search_type=track",
      },
    ]);
  });
});

describe("toRecommendedTracks", () => {
  const metadata: ReadonlyMap<string, LbRecordingMetadata> = new Map([
    ["r-low", { name: "Low", artist: "Art" }],
    ["r-top", { name: "Top", artist: "Art" }],
    ["r-mid", { name: "Mid", artist: "Art" }],
    ["r-top-dup", { name: "TOP!", artist: "art" }],
  ]);

  it("returns [] for empty input", () => {
    expect(toRecommendedTracks([], metadata, 10)).toEqual([]);
  });

  it("orders by score desc and maps name, artist and url", () => {
    const result = toRecommendedTracks(
      [
        { mbid: "r-low", score: 0.1 },
        { mbid: "r-top", score: 0.9 },
        { mbid: "r-mid", score: 0.5 },
      ],
      metadata,
      10,
    );
    expect(result).toEqual([
      {
        name: "Top",
        artist: "Art",
        url: "https://musicbrainz.org/recording/r-top",
      },
      {
        name: "Mid",
        artist: "Art",
        url: "https://musicbrainz.org/recording/r-mid",
      },
      {
        name: "Low",
        artist: "Art",
        url: "https://musicbrainz.org/recording/r-low",
      },
    ]);
  });

  it("drops recommendations without metadata", () => {
    const result = toRecommendedTracks(
      [
        { mbid: "r-unknown", score: 0.99 },
        { mbid: "r-mid", score: 0.5 },
      ],
      metadata,
      10,
    );
    expect(result.map((track) => track.url)).toEqual([
      "https://musicbrainz.org/recording/r-mid",
    ]);
  });

  it("dedupes by normalized artist and title, keeping the higher score", () => {
    const result = toRecommendedTracks(
      [
        { mbid: "r-top", score: 0.4 },
        { mbid: "r-mid", score: 0.6 },
        { mbid: "r-top-dup", score: 0.8 },
      ],
      metadata,
      10,
    );
    expect(result).toEqual([
      {
        name: "TOP!",
        artist: "art",
        url: "https://musicbrainz.org/recording/r-top-dup",
      },
      {
        name: "Mid",
        artist: "Art",
        url: "https://musicbrainz.org/recording/r-mid",
      },
    ]);
  });

  it("applies the limit after sorting so the highest-scored items survive", () => {
    const result = toRecommendedTracks(
      [
        { mbid: "r-low", score: 0.1 },
        { mbid: "r-mid", score: 0.5 },
        { mbid: "r-top", score: 0.9 },
      ],
      metadata,
      2,
    );
    expect(result.map((track) => track.name)).toEqual(["Top", "Mid"]);
  });

  it("applies the limit after dedupe so a duplicate does not consume a slot", () => {
    const result = toRecommendedTracks(
      [
        { mbid: "r-low", score: 0.1 },
        { mbid: "r-top", score: 0.9 },
        { mbid: "r-top-dup", score: 0.8 },
      ],
      metadata,
      2,
    );
    expect(result.map((track) => track.name)).toEqual(["Top", "Low"]);
  });

  it("returns [] for a non-positive limit", () => {
    expect(
      toRecommendedTracks([{ mbid: "r-top", score: 0.9 }], metadata, 0),
    ).toEqual([]);
  });
});
