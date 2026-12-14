import { describe, expect, it } from "vitest";
import type { LbListen } from "../../listenbrainz-client/index.js";
import {
  periodStartSeconds,
  topArtistsFromListens,
  topTracksFromListens,
} from "./listen-stats.js";
import { artistUrl, recordingUrl } from "./user-stats.js";

const NOW = 1_800_000_000;
const DAY = 86_400;

const listen = (
  artist: string,
  track: string,
  overrides: Readonly<Partial<LbListen>> = {},
): LbListen => ({ listenedAt: NOW - 60, artist, track, ...overrides });

describe("periodStartSeconds", () => {
  it("returns undefined for overall and missing period", () => {
    expect(periodStartSeconds("overall", NOW)).toBeUndefined();
    expect(periodStartSeconds(undefined, NOW)).toBeUndefined();
  });

  it.each([
    ["7day", 7],
    ["1month", 30],
    ["3month", 90],
    ["6month", 180],
    ["12month", 365],
  ] as const)("maps %s to %i days before now", (period, days) => {
    expect(periodStartSeconds(period, NOW)).toBe(NOW - days * DAY);
  });
});

describe("topArtistsFromListens", () => {
  it("counts listens per artist and sorts by playcount descending", () => {
    const listens = [
      listen("Low", "Lullaby"),
      listen("Slowdive", "Alison"),
      listen("Slowdive", "When the Sun Hits"),
      listen("Low", "Words"),
      listen("Slowdive", "Souvlaki Space Station"),
      listen("Codeine", "D"),
    ];

    expect(topArtistsFromListens(listens, "overall", NOW, 10)).toEqual([
      { name: "Slowdive", playcount: 3, url: artistUrl("Slowdive") },
      { name: "Low", playcount: 2, url: artistUrl("Low") },
      { name: "Codeine", playcount: 1, url: artistUrl("Codeine") },
    ]);
  });

  it("leaves mbid undefined", () => {
    const [top] = topArtistsFromListens(
      [listen("Low", "Words")],
      undefined,
      NOW,
      1,
    );
    expect(top?.mbid).toBeUndefined();
  });

  it("keeps the artist whose count is higher when limit cuts the list", () => {
    const listens = [
      listen("Codeine", "D"),
      listen("Codeine", "Cigarette Machine"),
      listen("Low", "Words"),
      listen("Low", "Lullaby"),
      listen("Low", "Shame"),
    ];

    expect(topArtistsFromListens(listens, "overall", NOW, 1)).toEqual([
      { name: "Low", playcount: 3, url: artistUrl("Low") },
    ]);
  });

  it("merges spelling variants and shows the majority spelling", () => {
    const listens = [
      listen("the beatles", "Help!"),
      listen("Beatles", "Yesterday"),
      listen("The Beatles", "Something"),
      listen("The Beatles", "Taxman"),
    ];

    expect(topArtistsFromListens(listens, "overall", NOW, 10)).toEqual([
      { name: "The Beatles", playcount: 4, url: artistUrl("The Beatles") },
    ]);
  });

  it("breaks playcount ties by name ascending", () => {
    const listens = [
      listen("Yo La Tengo", "Autumn Sweater"),
      listen("Arab Strap", "The First Big Weekend"),
      listen("Mogwai", "Mogwai Fear Satan"),
    ];

    expect(
      topArtistsFromListens(listens, "overall", NOW, 10).map((a) => a.name),
    ).toEqual(["Arab Strap", "Mogwai", "Yo La Tengo"]);
  });

  it("includes a listen exactly at the period start and excludes one second earlier", () => {
    const start = NOW - 7 * DAY;
    const listens = [
      listen("Excluded", "x", { listenedAt: start - 1 }),
      listen("Included", "y", { listenedAt: start }),
    ];

    expect(topArtistsFromListens(listens, "7day", NOW, 10)).toEqual([
      { name: "Included", playcount: 1, url: artistUrl("Included") },
    ]);
  });

  it("counts only in-period listens toward the playcount", () => {
    const listens = [
      listen("Low", "Old", { listenedAt: NOW - 40 * DAY }),
      listen("Low", "Older", { listenedAt: NOW - 50 * DAY }),
      listen("Codeine", "D"),
      listen("Codeine", "Pea"),
      listen("Low", "New"),
    ];

    expect(topArtistsFromListens(listens, "1month", NOW, 10)).toEqual([
      { name: "Codeine", playcount: 2, url: artistUrl("Codeine") },
      { name: "Low", playcount: 1, url: artistUrl("Low") },
    ]);
  });

  it("returns an empty list for a non-positive limit or no listens", () => {
    expect(
      topArtistsFromListens([listen("Low", "Words")], undefined, NOW, 0),
    ).toEqual([]);
    expect(topArtistsFromListens([], undefined, NOW, 5)).toEqual([]);
  });

  it("skips listens with a blank artist and keeps punctuation-only names", () => {
    const listens = [listen("  ", "x"), listen("!!!", "Me and Giuliani")];

    expect(topArtistsFromListens(listens, undefined, NOW, 10)).toEqual([
      { name: "!!!", playcount: 1, url: artistUrl("!!!") },
    ]);
  });
});

describe("topTracksFromListens", () => {
  it("counts an unsorted listen fixture into exact track playcounts", () => {
    const listens = [
      listen("Low", "Words"),
      listen("Slowdive", "Alison"),
      listen("Slowdive", "Alison"),
      listen("Low", "Lullaby"),
      listen("Slowdive", "Alison"),
      listen("Low", "Lullaby"),
    ];

    expect(topTracksFromListens(listens, undefined, NOW, 10)).toEqual([
      {
        name: "Alison",
        artist: "Slowdive",
        mbid: undefined,
        playcount: 3,
        url: recordingUrl("Slowdive", "Alison"),
      },
      {
        name: "Lullaby",
        artist: "Low",
        mbid: undefined,
        playcount: 2,
        url: recordingUrl("Low", "Lullaby"),
      },
      {
        name: "Words",
        artist: "Low",
        mbid: undefined,
        playcount: 1,
        url: recordingUrl("Low", "Words"),
      },
    ]);
  });

  it("groups by recording mbid even when the spellings differ", () => {
    const listens = [
      listen("Sigur Ros", "Hoppipolla (Live)", { recordingMbid: "rec-1" }),
      listen("Sigur Rós", "Hoppípolla", { recordingMbid: "rec-1" }),
      listen("Sigur Rós", "Hoppípolla", { recordingMbid: "rec-1" }),
    ];

    expect(topTracksFromListens(listens, undefined, NOW, 10)).toEqual([
      {
        name: "Hoppípolla",
        artist: "Sigur Rós",
        mbid: "rec-1",
        playcount: 3,
        url: recordingUrl("Sigur Rós", "Hoppípolla", "rec-1"),
      },
    ]);
  });

  it("keeps recordings with different mbids apart despite equal names", () => {
    const listens = [
      listen("Low", "Words", { recordingMbid: "studio" }),
      listen("Low", "Words", { recordingMbid: "live" }),
      listen("Low", "Words", { recordingMbid: "studio" }),
    ];

    expect(
      topTracksFromListens(listens, undefined, NOW, 10).map((t) => [
        t.mbid,
        t.playcount,
      ]),
    ).toEqual([
      ["studio", 2],
      ["live", 1],
    ]);
  });

  it("merges normalized name variants and verifies the rendered count and chosen spelling", () => {
    const listens = [
      listen("the cure", "Pictures of You"),
      listen("The Cure", "Pictures Of You"),
      listen("The Cure", "Pictures Of You"),
    ];

    expect(topTracksFromListens(listens, undefined, NOW, 10)).toEqual([
      {
        name: "Pictures of You",
        artist: "the cure",
        mbid: undefined,
        playcount: 3,
        url: recordingUrl("the cure", "Pictures of You"),
      },
    ]);
  });

  it("keeps the track whose count is higher when limit cuts the list", () => {
    const listens = [
      listen("A", "First"),
      listen("A", "First"),
      listen("B", "Second"),
      listen("B", "Second"),
      listen("B", "Second"),
    ];

    expect(
      topTracksFromListens(listens, undefined, NOW, 1).map((t) => [
        t.name,
        t.playcount,
      ]),
    ).toEqual([["Second", 3]]);
  });

  it("breaks playcount ties by track name ascending", () => {
    const listens = [
      listen("X", "Zebra"),
      listen("Y", "Apple"),
      listen("Z", "Mango"),
    ];

    expect(
      topTracksFromListens(listens, undefined, NOW, 10).map((t) => t.name),
    ).toEqual(["Apple", "Mango", "Zebra"]);
  });

  it("keeps recordings with distinct MBIDs separate despite equal names", () => {
    const listens = [
      listen("Low", "Words", { recordingMbid: "studio" }),
      listen("Low", "Words", { recordingMbid: "live" }),
      listen("Low", "Words", { recordingMbid: "studio" }),
    ];

    expect(
      topTracksFromListens(listens, undefined, NOW, 10).map((track) => [
        track.mbid,
        track.playcount,
      ]),
    ).toEqual([
      ["studio", 2],
      ["live", 1],
    ]);
  });

  it("applies the period boundary", () => {
    const start = NOW - 90 * DAY;
    const listens = [
      listen("Low", "Words", { listenedAt: start - 1 }),
      listen("Low", "Words", { listenedAt: start }),
      listen("Low", "Words", { listenedAt: NOW }),
    ];

    expect(
      topTracksFromListens(listens, "3month", NOW, 10).map((t) => t.playcount),
    ).toEqual([2]);
  });
});
