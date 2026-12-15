import { describe, expect, it } from "vitest";
import {
  recommendedTracksFromSimilarArtists,
  selectFallbackArtists,
  type SeedSimilarArtists,
} from "./recommended-fallback.js";
import type {
  LbSimilarArtist,
  LbTopRecording,
} from "../../listenbrainz-client/index.js";

const recording = (
  mbid: string,
  name: string,
  artist: string,
  listenCount: number,
): LbTopRecording => ({
  mbid,
  name,
  artist,
  listenCount,
  userCount: 1,
});

describe("recommendedTracksFromSimilarArtists", () => {
  it("keeps the highest-count duplicate MBID before applying the limit", () => {
    const recommendations = recommendedTracksFromSimilarArtists(
      [
        recording("r-low", "Low", "Artist A", 3),
        recording("r-z", "Zebra", "Artist B", 12),
        recording("r-high", "High", "Artist A", 9),
        recording("r-high", "High (Remastered)", "Artist A", 15),
      ],
      2,
    );

    expect(recommendations).toEqual([
      {
        name: "High (Remastered)",
        artist: "Artist A",
        url: "https://musicbrainz.org/recording/r-high",
      },
      {
        name: "Zebra",
        artist: "Artist B",
        url: "https://musicbrainz.org/recording/r-z",
      },
    ]);
  });

  it("keeps the first occurrence of a duplicate MBID on equal counts", () => {
    expect(
      recommendedTracksFromSimilarArtists(
        [
          recording("r-tie", "Tie (First)", "Artist A", 7),
          recording("r-tie", "Tie (Second)", "Artist A", 7),
        ],
        5,
      ).map(({ name }) => name),
    ).toEqual(["Tie (First)"]);
  });

  it("dedupes 60 000 unsorted recordings across 20 artists without quadratic blow-up", () => {
    const base = Array.from({ length: 20 }, (_, artistIndex) =>
      Array.from({ length: 3000 }, (_, index) =>
        recording(
          `m-${artistIndex}-${index % 2500}`,
          `Track ${artistIndex}-${index}`,
          `Artist ${artistIndex}`,
          ((index * 7919 + artistIndex * 104729) % 997) + 1,
        ),
      ),
    ).flat();
    const planted = [
      recording("p-shared", "Shared (Demo)", "Artist 3", 4),
      recording("p-late", "Late Riser (Edit)", "Artist 7", 2),
      recording("p-falling", "Falling", "Artist 12", 4800),
      recording("p-cutoff", "Cutoff", "Artist 5", 1500),
      recording("p-shared", "Shared", "Artist 3", 5200),
      recording("p-falling", "Falling (Reprise)", "Artist 12", 900),
      recording("p-late", "Late Riser", "Artist 7", 3100),
      recording("p-solo", "Solo", "Artist 19", 2000),
    ];
    const recordings = [
      ...base.slice(0, 20000),
      ...planted.slice(0, 3),
      ...base.slice(20000, 45000),
      ...planted.slice(3, 6),
      ...base.slice(45000),
      ...planted.slice(6),
    ];

    const started = performance.now();
    const recommendations = recommendedTracksFromSimilarArtists(recordings, 4);
    const elapsed = performance.now() - started;

    expect(recordings).toHaveLength(60008);
    expect(recommendations).toEqual([
      {
        name: "Shared",
        artist: "Artist 3",
        url: "https://musicbrainz.org/recording/p-shared",
      },
      {
        name: "Falling",
        artist: "Artist 12",
        url: "https://musicbrainz.org/recording/p-falling",
      },
      {
        name: "Late Riser",
        artist: "Artist 7",
        url: "https://musicbrainz.org/recording/p-late",
      },
      {
        name: "Solo",
        artist: "Artist 19",
        url: "https://musicbrainz.org/recording/p-solo",
      },
    ]);
    expect(elapsed).toBeLessThan(3000);
  });
});

const similar = (
  mbid: string,
  name: string,
  score: number,
): LbSimilarArtist => ({
  mbid,
  name,
  score,
});

describe("selectFallbackArtists", () => {
  const seeds: readonly SeedSimilarArtists[] = [
    {
      seed: "Björk",
      similar: [
        similar("m-low", "Low", 10),
        similar("m-sigur", "Sigur Rós", 80),
        similar("m-bjork-alias", "BJORK", 95),
        similar("m-mum", "múm", 40),
      ],
    },
    {
      seed: "The Knife",
      similar: [
        similar("m-robyn", "Robyn", 20),
        similar("m-mum", "Múm", 99),
        similar("m-knife", "knife", 100),
        similar("m-fever", "Fever Ray", 60),
        similar("m-bjork", "bjork", 70),
      ],
    },
  ];

  it("interleaves per-seed score ranks and cuts the lowest-ranked at the limit", () => {
    // seed 0 ranks: Sigur Rós 0, múm 1, Low 2; seed 1 ranks: Múm 0, Fever Ray 1, Robyn 2
    expect(selectFallbackArtists(seeds, 3)).toEqual([
      similar("m-sigur", "Sigur Rós", 80),
      similar("m-mum", "Múm", 99),
      similar("m-fever", "Fever Ray", 60),
    ]);
  });

  it("keeps the rest in rank-then-seed order without the limit cutting", () => {
    expect(selectFallbackArtists(seeds, 10).map(({ mbid }) => mbid)).toEqual([
      "m-sigur",
      "m-mum",
      "m-fever",
      "m-low",
      "m-robyn",
    ]);
  });

  it("excludes seed artists by normalized name across all seeds' lists", () => {
    const mbids = selectFallbackArtists(seeds, 10).map(({ mbid }) => mbid);

    expect(mbids).not.toContain("m-bjork-alias");
    expect(mbids).not.toContain("m-bjork");
    expect(mbids).not.toContain("m-knife");
  });

  it("does not let an excluded seed variant consume a rank", () => {
    const [first] = selectFallbackArtists(
      [
        {
          seed: "Sigur Rós",
          similar: [
            similar("m-a", "Alpha", 1),
            similar("m-sigur", "SIGUR ROS", 9),
          ],
        },
        { seed: "Low", similar: [similar("m-b", "Beta", 5)] },
      ],
      1,
    );

    expect(first).toEqual(similar("m-a", "Alpha", 1));
  });

  it("dedupes by MBID keeping the better-ranked occurrence", () => {
    const selected = selectFallbackArtists(
      [
        {
          seed: "Seed One",
          similar: [
            similar("m-x", "Shared", 90),
            similar("m-dup", "Dup (seed 1)", 5),
          ],
        },
        {
          seed: "Seed Two",
          similar: [
            similar("m-dup", "Dup (seed 2)", 50),
            similar("m-y", "Other", 1),
          ],
        },
      ],
      10,
    );

    expect(selected).toEqual([
      similar("m-x", "Shared", 90),
      similar("m-dup", "Dup (seed 2)", 50),
      similar("m-y", "Other", 1),
    ]);
  });

  it("falls back to the normalized name when the MBID is empty", () => {
    const selected = selectFallbackArtists(
      [
        {
          seed: "A",
          similar: [similar("", "Rival Sons", 3), similar("", "  ", 99)],
        },
        { seed: "B", similar: [similar("", "rival sons!", 8)] },
      ],
      10,
    );

    expect(selected).toEqual([similar("", "Rival Sons", 3)]);
  });

  it("returns nothing for a non-positive limit or no seeds", () => {
    expect(selectFallbackArtists(seeds, 0)).toEqual([]);
    expect(selectFallbackArtists(seeds, -2)).toEqual([]);
    expect(selectFallbackArtists([], 5)).toEqual([]);
  });
});
