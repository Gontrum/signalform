import { describe, expect, it } from "vitest";
import { exactDiscogsArtist, exactDiscogsMaster } from "./discogs-matches.js";

const artists = [
  { id: 104129, name: "Radioheads" },
  { id: 3840, name: "Radiohead" },
  { id: 8, name: "Radiohead (2)" },
];

const masters = [
  { id: 1220000, title: "Radiohead - OK Computer OKNOTOK" },
  { id: 21491, title: "Radiohead - OK Computer" },
  { id: 500, title: "Tribute Band - OK Computer" },
];

describe("exact Discogs search matching", () => {
  it("chooses an exact normalized artist match from unsorted search hits", () => {
    expect(exactDiscogsArtist("radiohead", artists)).toEqual({
      id: 3840,
      name: "Radiohead",
    });
    expect(exactDiscogsArtist("Nobody", artists)).toBeUndefined();
  });

  it("matches both exact artist and release title rather than a title prefix", () => {
    expect(exactDiscogsMaster("Radiohead", "OK Computer", masters)).toEqual({
      id: 21491,
      title: "Radiohead - OK Computer",
    });
    expect(exactDiscogsMaster("Other", "OK Computer", masters)).toBeUndefined();
  });
});
