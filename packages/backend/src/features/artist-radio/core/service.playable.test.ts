import { describe, expect, test } from "vitest";
import { findArtistRadioMatch, selectArtistRadioPlayable } from "./service.js";

describe("findArtistRadioMatch", () => {
  test("matches a diacritic seed against a longer, differently cased track artist", () => {
    const match = findArtistRadioMatch("Björk", [
      { artist: "bjork feat. X", url: "tidal://11.flc" },
    ]);

    expect(match).toEqual({ url: "tidal://11.flc", artist: "Björk" });
  });

  test("matches when the track artist is contained in the seed artist", () => {
    const match = findArtistRadioMatch("Sigur Rós & Friends", [
      { artist: "SIGUR ROS", url: "tidal://12.flc" },
    ]);

    expect(match).toEqual({
      url: "tidal://12.flc",
      artist: "Sigur Rós & Friends",
    });
  });

  test("skips non-matching tracks before the match", () => {
    const match = findArtistRadioMatch("Björk", [
      { artist: "Portishead", url: "tidal://1.flc" },
      { artist: "Massive Attack", url: "tidal://2.flc" },
      { artist: "Bjork", url: "tidal://3.flc" },
      { artist: "Björk", url: "tidal://4.flc" },
    ]);

    expect(match).toEqual({ url: "tidal://3.flc", artist: "Björk" });
  });

  test("returns undefined when no track artist matches", () => {
    expect(
      findArtistRadioMatch("Björk", [
        { artist: "Portishead", url: "tidal://1.flc" },
        { artist: "Tricky", url: "tidal://2.flc" },
      ]),
    ).toBeUndefined();
  });

  test("returns undefined for an empty track list", () => {
    expect(findArtistRadioMatch("Björk", [])).toBeUndefined();
  });

  test("returns undefined when the first matching track has an empty URL, without falling through to a later match", () => {
    expect(
      findArtistRadioMatch("Björk", [
        { artist: "Portishead", url: "tidal://1.flc" },
        { artist: "Björk", url: "" },
        { artist: "Björk", url: "tidal://3.flc" },
      ]),
    ).toBeUndefined();
  });
});

describe("selectArtistRadioPlayable", () => {
  test("drops undefined entries and keeps the remaining order", () => {
    const result = selectArtistRadioPlayable(
      [
        undefined,
        { url: "tidal://9.flc", artist: "Zola" },
        undefined,
        { url: "tidal://2.flc", artist: "Abel" },
        undefined,
      ],
      12,
    );

    expect(result).toEqual([
      { url: "tidal://9.flc", artist: "Zola" },
      { url: "tidal://2.flc", artist: "Abel" },
    ]);
  });

  test("keeps the first artist when the same URL is found for different artists", () => {
    const result = selectArtistRadioPlayable(
      [
        { url: "tidal://5.flc", artist: "Zola" },
        { url: "tidal://1.flc", artist: "Mira" },
        { url: " tidal://5.flc ", artist: "Abel" },
      ],
      12,
    );

    expect(result).toEqual([
      { url: "tidal://5.flc", artist: "Zola" },
      { url: "tidal://1.flc", artist: "Mira" },
    ]);
  });

  test("applies the cap after deduplication", () => {
    const distinct = Array.from({ length: 14 }, (_, index) => ({
      url: `tidal://${14 - index}.flc`,
      artist: `Artist ${14 - index}`,
    }));
    const found = [
      distinct[0],
      { url: "tidal://14.flc", artist: "Duplicate A" },
      undefined,
      ...distinct.slice(1, 5),
      { url: "tidal://12.flc", artist: "Duplicate B" },
      ...distinct.slice(5),
    ];

    const result = selectArtistRadioPlayable(found, 12);

    expect(result).toEqual(distinct.slice(0, 12));
    expect(result.map((entry) => entry.url)).not.toContain("tidal://2.flc");
    expect(result.map((entry) => entry.url)).not.toContain("tidal://1.flc");
  });

  test("returns an empty list when nothing was found or the cap is 0", () => {
    expect(selectArtistRadioPlayable([undefined, undefined], 12)).toEqual([]);
    expect(
      selectArtistRadioPlayable([{ url: "tidal://1.flc", artist: "Mira" }], 0),
    ).toEqual([]);
  });
});
