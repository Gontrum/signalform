import { describe, expect, it } from "vitest";

import type { DeezerAlbum, DeezerTrack } from "../../deezer-client/index.js";
import {
  byScoreDesc,
  durationOrUndefined,
  toDeezerRadioTracks,
  toDeezerRelatedArtists,
  toDeezerTopAlbums,
  toDeezerTopTracks,
  toLbSimilarArtists,
  toLbSimilarTracks,
  toLbTopAlbums,
  toLbTopTracks,
} from "./mappers.js";

const deezerTrack = (
  id: number,
  title: string,
  artistName: string,
  durationSec: number,
  rank: number,
): DeezerTrack => ({
  id,
  title,
  artistName,
  durationSec,
  rank,
  link: `https://www.deezer.com/track/${id}`,
});

const deezerAlbum = (
  id: number,
  title: string,
  fans: number,
  recordType: string,
): DeezerAlbum => ({
  id,
  title,
  fans,
  recordType,
  link: `https://www.deezer.com/album/${id}`,
});

describe("byScoreDesc", () => {
  it("sorts by score descending without mutating the input", () => {
    const input = [
      { id: "a", score: 2 },
      { id: "b", score: 9 },
      { id: "c", score: 5 },
    ];
    expect(byScoreDesc(input).map((item) => item.id)).toEqual(["b", "c", "a"]);
    expect(input.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });
});

describe("durationOrUndefined", () => {
  it("keeps positive seconds", () => {
    expect(durationOrUndefined(215)).toBe(215);
  });

  it.each([0, -3])("maps %d to undefined", (seconds) => {
    expect(durationOrUndefined(seconds)).toBeUndefined();
  });
});

describe("toLbSimilarArtists", () => {
  it("sorts by score, derives matches from the max, and cuts at the limit", () => {
    const result = toLbSimilarArtists(
      [
        { mbid: "low", name: "Low", score: 50 },
        { mbid: "top", name: "Top", score: 200 },
        { mbid: "mid", name: "Mid", score: 100 },
      ],
      2,
    );
    expect(result).toEqual([
      {
        name: "Top",
        mbid: "top",
        match: 1,
        url: "https://listenbrainz.org/artist/top/",
      },
      {
        name: "Mid",
        mbid: "mid",
        match: 0.5,
        url: "https://listenbrainz.org/artist/mid/",
      },
    ]);
  });

  it("returns an empty array for no entries", () => {
    expect(toLbSimilarArtists([], 10)).toEqual([]);
  });
});

describe("toDeezerRelatedArtists", () => {
  it("derives matches from position within the kept slice", () => {
    const result = toDeezerRelatedArtists(
      [
        { id: 3, name: "Zeta", link: "https://www.deezer.com/artist/3" },
        { id: 1, name: "Alpha", link: "https://www.deezer.com/artist/1" },
        { id: 2, name: "Beta", link: "https://www.deezer.com/artist/2" },
        { id: 4, name: "Cut", link: "https://www.deezer.com/artist/4" },
      ],
      3,
    );
    expect(result).toEqual([
      { name: "Zeta", match: 1, url: "https://www.deezer.com/artist/3" },
      { name: "Alpha", match: 0.667, url: "https://www.deezer.com/artist/1" },
      { name: "Beta", match: 0.333, url: "https://www.deezer.com/artist/2" },
    ]);
  });
});

describe("toLbSimilarTracks", () => {
  it("drops the seed before scoring, sorts, and cuts at the limit", () => {
    const result = toLbSimilarTracks(
      [
        { mbid: "r1", name: "Song One", artist: "Other A", score: 40 },
        { mbid: "seed", name: "Hey Jude!", artist: "The Beatles", score: 400 },
        { mbid: "r2", name: "Song Two", artist: "Other B", score: 80 },
        { mbid: "r3", name: "Song Three", artist: "Other C", score: 20 },
      ],
      "Beatles",
      "hey jude",
      2,
    );
    expect(result).toEqual([
      {
        name: "Song Two",
        artist: "Other B",
        mbid: "r2",
        match: 1,
        url: "https://musicbrainz.org/recording/r2",
      },
      {
        name: "Song One",
        artist: "Other A",
        mbid: "r1",
        match: 0.5,
        url: "https://musicbrainz.org/recording/r1",
      },
    ]);
  });
});

describe("toDeezerRadioTracks", () => {
  it("drops the seed, cuts at the limit, and maps position and duration", () => {
    const result = toDeezerRadioTracks(
      [
        deezerTrack(11, "First", "Artist A", 0, 5),
        deezerTrack(12, "Hey Jude", "The Beatles", 431, 900),
        deezerTrack(13, "Second", "Artist B", 200, 1),
        deezerTrack(14, "Cut", "Artist C", 150, 999),
      ],
      "Beatles",
      "Hey Jude",
      2,
    );
    expect(result).toEqual([
      {
        name: "First",
        artist: "Artist A",
        match: 1,
        duration: undefined,
        url: "https://www.deezer.com/track/11",
      },
      {
        name: "Second",
        artist: "Artist B",
        match: 0.5,
        duration: 200,
        url: "https://www.deezer.com/track/13",
      },
    ]);
  });
});

describe("toDeezerTopTracks", () => {
  it("keeps Deezer order, uses rank as playcount, and zero listeners", () => {
    const result = toDeezerTopTracks(
      [
        deezerTrack(21, "Low Rank First", "Band", 180, 100),
        deezerTrack(22, "High Rank Second", "Band", 200, 9000),
        deezerTrack(23, "Cut", "Band", 210, 50000),
      ],
      2,
    );
    expect(result).toEqual([
      {
        name: "Low Rank First",
        artist: "Band",
        playcount: 100,
        listeners: 0,
        url: "https://www.deezer.com/track/21",
      },
      {
        name: "High Rank Second",
        artist: "Band",
        playcount: 9000,
        listeners: 0,
        url: "https://www.deezer.com/track/22",
      },
    ]);
  });
});

describe("toLbTopTracks", () => {
  it("maps listen and user counts and cuts at the limit", () => {
    const result = toLbTopTracks(
      [
        {
          mbid: "t1",
          name: "One",
          artist: "Band",
          listenCount: 10,
          userCount: 3,
        },
        {
          mbid: "t2",
          name: "Two",
          artist: "Band",
          listenCount: 70,
          userCount: 9,
        },
        {
          mbid: "t3",
          name: "Cut",
          artist: "Band",
          listenCount: 99,
          userCount: 99,
        },
      ],
      2,
    );
    expect(result).toEqual([
      {
        name: "One",
        artist: "Band",
        mbid: "t1",
        playcount: 10,
        listeners: 3,
        url: "https://musicbrainz.org/recording/t1",
      },
      {
        name: "Two",
        artist: "Band",
        mbid: "t2",
        playcount: 70,
        listeners: 9,
        url: "https://musicbrainz.org/recording/t2",
      },
    ]);
  });
});

describe("toDeezerTopAlbums", () => {
  it("ranks albums and EPs by fans, uses the resolved artist name, and cuts at the limit", () => {
    const result = toDeezerTopAlbums(
      [
        deezerAlbum(1, "Small Album", 10, "album"),
        deezerAlbum(2, "Hit Single", 999, "single"),
        deezerAlbum(3, "Big EP", 300, "ep"),
        deezerAlbum(4, "Mid Album", 50, "album"),
      ],
      "Resolved Artist",
      2,
    );
    expect(result).toEqual([
      {
        name: "Big EP",
        artist: "Resolved Artist",
        playcount: 300,
        url: "https://www.deezer.com/album/3",
      },
      {
        name: "Mid Album",
        artist: "Resolved Artist",
        playcount: 50,
        url: "https://www.deezer.com/album/4",
      },
    ]);
  });
});

describe("toLbTopAlbums", () => {
  it("maps listen counts and release-group urls and cuts at the limit", () => {
    const result = toLbTopAlbums(
      [
        { mbid: "g1", name: "First", artist: "Band", listenCount: 5 },
        { mbid: "g2", name: "Second", artist: "Band", listenCount: 500 },
        { mbid: "g3", name: "Cut", artist: "Band", listenCount: 5000 },
      ],
      2,
    );
    expect(result).toEqual([
      {
        name: "First",
        artist: "Band",
        mbid: "g1",
        playcount: 5,
        url: "https://musicbrainz.org/release-group/g1",
      },
      {
        name: "Second",
        artist: "Band",
        mbid: "g2",
        playcount: 500,
        url: "https://musicbrainz.org/release-group/g2",
      },
    ]);
  });
});
