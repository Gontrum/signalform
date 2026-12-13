import { describe, expect, it } from "vitest";

import {
  pickTagPlaylist,
  rankGenreMatches,
  toDeezerTagTracks,
  toLbTagTracks,
} from "./tags.js";

describe("rankGenreMatches", () => {
  const genres = [
    "trip hop",
    "chopped and screwed",
    "hop",
    "hip hop",
    "hopepunk",
    "shoegaze",
  ] as const;

  it("orders by tier, then length, then alphabetically and drops non-matches", () => {
    expect(rankGenreMatches("hop", genres, 10).map((g) => g.name)).toEqual([
      "hop",
      "hopepunk",
      "hip hop",
      "trip hop",
      "chopped and screwed",
    ]);
  });

  it("breaks equal tier and length alphabetically", () => {
    expect(
      rankGenreMatches("rock", ["rock zz", "rock aa", "rock mm"], 10).map(
        (g) => g.name,
      ),
    ).toEqual(["rock aa", "rock mm", "rock zz"]);
  });

  it("keeps the best-ranked entries at the limit cutoff", () => {
    expect(rankGenreMatches("hop", genres, 3).map((g) => g.name)).toEqual([
      "hop",
      "hopepunk",
      "hip hop",
    ]);
  });

  it("compares normalized names but returns the original name", () => {
    const [match] = rankGenreMatches("Trip Hop!", ["shoegaze", "trip hop"], 5);
    expect(match).toEqual({
      name: "trip hop",
      count: 0,
      url: "https://musicbrainz.org/search?type=genre&query=trip%20hop",
    });
  });

  it("matches hyphenated and spaced spellings as exact", () => {
    const hyphenGenres = [
      "trip hop mix",
      "post-rock",
      "trip hop",
      "triphopper",
    ];
    expect(
      rankGenreMatches("Trip-Hop", hyphenGenres, 10).map((g) => g.name),
    ).toEqual(["trip hop", "triphopper", "trip hop mix"]);
    expect(
      rankGenreMatches("post rock", hyphenGenres, 10).map((g) => g.name),
    ).toEqual(["post-rock"]);
  });

  it("keeps the word-start tier on the spaced form", () => {
    expect(
      rankGenreMatches("hop", ["triphop", "trip hop"], 10).map((g) => g.name),
    ).toEqual(["trip hop", "triphop"]);
  });

  it("returns nothing for an empty normalized query", () => {
    expect(rankGenreMatches(" -! ", genres, 10)).toEqual([]);
  });
});

describe("toLbTagTracks", () => {
  const metadata = new Map([
    ["m3", { name: "Teardrop", artist: "Massive Attack" }],
    ["m1", { name: "Glory Box", artist: "Portishead" }],
    ["m2", { name: "teardrop!", artist: "massive attack" }],
    ["m4", { name: "Roads", artist: "Portishead" }],
  ]);

  it("keeps input order, skips missing metadata and drops later duplicates", () => {
    expect(toLbTagTracks(["m3", "mX", "m1", "m2", "m4"], metadata, 10)).toEqual(
      [
        {
          name: "Teardrop",
          artist: "Massive Attack",
          mbid: "m3",
          url: "https://musicbrainz.org/recording/m3",
        },
        {
          name: "Glory Box",
          artist: "Portishead",
          mbid: "m1",
          url: "https://musicbrainz.org/recording/m1",
        },
        {
          name: "Roads",
          artist: "Portishead",
          mbid: "m4",
          url: "https://musicbrainz.org/recording/m4",
        },
      ],
    );
  });

  it("keeps the first of duplicates and applies the limit after dedupe", () => {
    expect(
      toLbTagTracks(["m2", "m3", "m4", "m1"], metadata, 2).map((t) => t.mbid),
    ).toEqual(["m2", "m4"]);
  });
});

describe("pickTagPlaylist", () => {
  it("prefers an exact title match over an earlier bigger contains-match", () => {
    const playlists = [
      { id: 1, title: "Best of Trip Hop", nbTracks: 200 },
      { id: 2, title: "TRIP HOP!", nbTracks: 40 },
    ];
    expect(pickTagPlaylist("trip hop", playlists)?.id).toBe(2);
  });

  it("picks the contains-match with the most tracks", () => {
    const playlists = [
      { id: 1, title: "Trip Hop Classics", nbTracks: 50 },
      { id: 2, title: "Trip Hop Essentials", nbTracks: 120 },
      { id: 3, title: "Late Night Trip Hop", nbTracks: 80 },
      { id: 4, title: "Shoegaze", nbTracks: 500 },
    ];
    expect(pickTagPlaylist("trip hop", playlists)?.id).toBe(2);
  });

  it("ignores an exact match that is too small", () => {
    const playlists = [
      { id: 1, title: "Trip Hop", nbTracks: 5 },
      { id: 2, title: "Trip Hop Mix", nbTracks: 30 },
    ];
    expect(pickTagPlaylist("trip hop", playlists)?.id).toBe(2);
  });

  it("returns undefined when every match is below minTracks", () => {
    const playlists = [
      { id: 1, title: "Trip Hop", nbTracks: 19 },
      { id: 2, title: "Trip Hop Mix", nbTracks: 10 },
    ];
    expect(pickTagPlaylist("trip hop", playlists)).toBeUndefined();
    expect(pickTagPlaylist("trip hop", playlists, 10)?.id).toBe(1);
  });

  it("matches a hyphenated tag against a spaced title", () => {
    const playlists = [
      { id: 1, title: "Hip Hop Party Megamix", nbTracks: 300 },
      { id: 2, title: "Hip Hop", nbTracks: 60 },
    ];
    expect(pickTagPlaylist("Hip-Hop", playlists)?.id).toBe(2);
  });

  it("does not match a short tag inside an unrelated word", () => {
    const playlists = [
      { id: 1, title: "Therapy Session", nbTracks: 300 },
      { id: 2, title: "Rap Caviar", nbTracks: 50 },
    ];
    expect(pickTagPlaylist("rap", playlists)?.id).toBe(2);
  });

  it("returns undefined when the tag only occurs inside a longer word", () => {
    expect(
      pickTagPlaylist("pop", [
        { id: 1, title: "Popcorn Party", nbTracks: 200 },
      ]),
    ).toBeUndefined();
  });

  it("matches a hyphenated tag against adjacent title words, not a longer word", () => {
    const playlists = [
      { id: 1, title: "Triphoppers", nbTracks: 90 },
      { id: 2, title: "Best of Trip Hop", nbTracks: 80 },
    ];
    expect(pickTagPlaylist("Trip-Hop", playlists)?.id).toBe(2);
    expect(
      pickTagPlaylist("Trip-Hop", [
        { id: 1, title: "Triphoppers", nbTracks: 90 },
      ]),
    ).toBeUndefined();
  });

  it("returns undefined for an empty normalized tag", () => {
    expect(
      pickTagPlaylist("!!", [{ id: 1, title: "Anything", nbTracks: 99 }]),
    ).toBeUndefined();
  });
});

describe("toDeezerTagTracks", () => {
  const tracks = [
    { title: "Roads", artistName: "Portishead", link: "https://deezer/1" },
    { title: "Angel", artistName: "Massive Attack", link: "https://deezer/2" },
    { title: "roads", artistName: "PORTISHEAD", link: "https://deezer/3" },
    { title: "Hymn", artistName: "Moby", link: "https://deezer/4" },
  ];

  it("drops later duplicates and maps fields", () => {
    expect(toDeezerTagTracks(tracks, 10)).toEqual([
      { name: "Roads", artist: "Portishead", url: "https://deezer/1" },
      { name: "Angel", artist: "Massive Attack", url: "https://deezer/2" },
      { name: "Hymn", artist: "Moby", url: "https://deezer/4" },
    ]);
  });

  it("applies the limit after dedupe", () => {
    expect(toDeezerTagTracks(tracks, 3).map((t) => t.url)).toEqual([
      "https://deezer/1",
      "https://deezer/2",
      "https://deezer/4",
    ]);
  });
});
