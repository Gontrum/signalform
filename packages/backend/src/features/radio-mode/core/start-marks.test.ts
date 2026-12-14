import { describe, expect, it } from "vitest";
import { buildRadioStartMarks } from "./start-marks.js";

describe("buildRadioStartMarks", () => {
  it("counts a repeated URL twice and every other URL once", () => {
    const marks = buildRadioStartMarks({
      urls: ["tidal://2.flc", "tidal://1.flc", "tidal://2.flc"],
      windowSize: 10,
    });

    expect(marks.radioUrlCounts).toEqual({
      "tidal://1.flc": 1,
      "tidal://2.flc": 2,
    });
  });

  it("counts a whitespace-padded URL under the trimmed key", () => {
    const marks = buildRadioStartMarks({
      urls: ["  tidal://7.flc ", "tidal://5.flc", "tidal://7.flc"],
      windowSize: 10,
    });

    expect(marks.radioUrlCounts).toEqual({
      "tidal://5.flc": 1,
      "tidal://7.flc": 2,
    });
  });

  it("ignores empty and whitespace-only URLs", () => {
    const marks = buildRadioStartMarks({
      urls: ["", "tidal://4.flc", "   "],
      windowSize: 10,
    });

    expect(marks.radioUrlCounts).toEqual({ "tidal://4.flc": 1 });
  });

  it("returns empty counts when no URL has a key", () => {
    expect(
      buildRadioStartMarks({ urls: ["", " "], windowSize: 10 }).radioUrlCounts,
    ).toEqual({});
  });

  it("keeps exactly the last windowSize artists in their given order", () => {
    const marks = buildRadioStartMarks({
      urls: [],
      artists: ["Zola", "Mira", "Abel", "Yann", "Bea"],
      windowSize: 3,
    });

    expect(marks.recentArtists).toEqual(["Abel", "Yann", "Bea"]);
  });

  it("keeps all artists, repeats included, when they fit the window", () => {
    const marks = buildRadioStartMarks({
      urls: [],
      artists: ["Mira", "Abel", "Mira"],
      windowSize: 5,
    });

    expect(marks.recentArtists).toEqual(["Mira", "Abel", "Mira"]);
  });

  it("returns no recent artists when artists are missing", () => {
    const marks = buildRadioStartMarks({
      urls: ["tidal://1.flc"],
      windowSize: 10,
    });

    expect(marks.recentArtists).toEqual([]);
  });

  it("returns no recent artists for a window size of 0", () => {
    const marks = buildRadioStartMarks({
      urls: ["tidal://1.flc"],
      artists: ["Mira", "Abel"],
      windowSize: 0,
    });

    expect(marks.recentArtists).toEqual([]);
    expect(marks.radioUrlCounts).toEqual({ "tidal://1.flc": 1 });
  });
});
