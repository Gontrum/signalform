import { describe, test, expect } from "vitest";
import {
  dedupeArtistNames,
  interleaveByArtist,
} from "./candidate-diversity.js";

type Track = { readonly artist: string; readonly name: string };

const track = (artist: string, name: string): Track => ({ artist, name });

const names = (tracks: readonly Track[]): readonly string[] =>
  tracks.map((t) => t.name);

describe("dedupeArtistNames", () => {
  test("drops case and whitespace variants, keeping the first spelling", () => {
    expect(
      dedupeArtistNames(["Muse", "Radiohead", "muse ", "Blur", "RADIOHEAD"]),
    ).toEqual(["Muse", "Radiohead", "Blur"]);
  });

  test("keeps the first spelling even when it is the untidy one", () => {
    expect(dedupeArtistNames([" blur", "Blur", "Muse"])).toEqual([
      " blur",
      "Muse",
    ]);
  });

  test("treats diacritic variants as one artist, keeping the first spelling", () => {
    expect(dedupeArtistNames(["Björk", "Bjork"])).toEqual(["Björk"]);
    expect(dedupeArtistNames(["Bjork", "Muse", "BJÖRK "])).toEqual([
      "Bjork",
      "Muse",
    ]);
  });

  test("returns an empty list for empty input", () => {
    expect(dedupeArtistNames([])).toEqual([]);
  });
});

describe("interleaveByArtist", () => {
  const clustered: readonly Track[] = [
    track("A", "A1"),
    track("A", "A2"),
    track("A", "A3"),
    track("B", "B1"),
    track("C", "C1"),
    track("B", "B2"),
  ];

  test("emits every artist's nth track before any artist's n+1th", () => {
    expect(names(interleaveByArtist(clustered))).toEqual([
      "A1",
      "B1",
      "C1",
      "A2",
      "B2",
      "A3",
    ]);
  });

  test("the first N tracks belong to N distinct artists", () => {
    const distinctArtists = new Set(clustered.map((t) => t.artist)).size;
    const head = interleaveByArtist(clustered).slice(0, distinctArtists);

    expect(distinctArtists).toBe(3);
    expect(new Set(head.map((t) => t.artist)).size).toBe(distinctArtists);
  });

  test("orders artists within a round by first appearance, not by where that round's track sits", () => {
    const input = [
      track("A", "A1"),
      track("B", "B1"),
      track("B", "B2"),
      track("A", "A2"),
    ];

    expect(names(interleaveByArtist(input))).toEqual(["A1", "B1", "A2", "B2"]);
  });

  test("groups case and whitespace variants of an artist together", () => {
    const input = [
      track("Muse", "M1"),
      track("muse ", "M2"),
      track("MUSE", "M3"),
      track("Blur", "B1"),
    ];

    expect(names(interleaveByArtist(input))).toEqual(["M1", "B1", "M2", "M3"]);
  });

  test("groups diacritic variants of an artist together", () => {
    const input = [
      track("Björk", "J1"),
      track("Bjork", "J2"),
      track("Blur", "B1"),
      track("bjork ", "J3"),
      track("Blur", "B2"),
    ];

    expect(names(interleaveByArtist(input))).toEqual([
      "J1",
      "B1",
      "J2",
      "B2",
      "J3",
    ]);
  });

  test("contains every input element exactly once", () => {
    const output = interleaveByArtist(clustered);

    expect(output).toHaveLength(clustered.length);
    expect(new Set(output).size).toBe(clustered.length);
    clustered.forEach((t) => expect(output).toContain(t));
  });

  test("leaves a single-artist list unchanged", () => {
    const input = [track("A", "A3"), track("A", "A1"), track("A", "A2")];

    expect(interleaveByArtist(input)).toEqual(input);
  });

  test("returns an empty list for empty input", () => {
    expect(interleaveByArtist([])).toEqual([]);
  });
});
