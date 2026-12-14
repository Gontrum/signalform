import { describe, expect, it } from "vitest";
import type { DiscogsError } from "../../discogs-client/index.js";
import type { HttpSourceError } from "../../http-source.js";
import {
  isLbListen,
  isListenArray,
  isMusicBrainzDetails,
  isMusicBrainzReleaseGroup,
  toHttpSourceError,
} from "./guards.js";

const releaseGroup = {
  mbid: "rg-1",
  title: "Kind of Blue",
  artist: "Miles Davis",
  score: 100,
};

const details = { mbid: "a-1", name: "Miles Davis", genres: [] };

const listen = {
  listenedAt: 1_700_000_000,
  artist: "Miles Davis",
  track: "So What",
};

describe("isMusicBrainzReleaseGroup", () => {
  it("accepts a complete release group", () => {
    expect(isMusicBrainzReleaseGroup(releaseGroup)).toBe(true);
  });

  it.each(["mbid", "title", "artist", "score"])(
    "rejects a release group without %s",
    (field) => {
      const { [field]: _omitted, ...rest } = releaseGroup as Readonly<
        Record<string, unknown>
      >;
      expect(isMusicBrainzReleaseGroup(rest)).toBe(false);
    },
  );

  it.each([
    { ...releaseGroup, mbid: 1 },
    { ...releaseGroup, title: null },
    { ...releaseGroup, artist: ["Miles Davis"] },
    { ...releaseGroup, score: "100" },
  ])("rejects wrong field types (%o)", (value) => {
    expect(isMusicBrainzReleaseGroup(value)).toBe(false);
  });

  it.each([null, undefined, "rg-1", 42])(
    "rejects non-objects (%s)",
    (value) => {
      expect(isMusicBrainzReleaseGroup(value)).toBe(false);
    },
  );
});

describe("isMusicBrainzDetails", () => {
  it("accepts details with optional fields absent or present", () => {
    expect(isMusicBrainzDetails(details)).toBe(true);
    expect(
      isMusicBrainzDetails({
        ...details,
        wikidataId: "Q93341",
        discogsId: 23755,
        genres: [{ name: "jazz", count: 3 }],
      }),
    ).toBe(true);
  });

  it.each(["mbid", "name", "genres"])("rejects details without %s", (field) => {
    const { [field]: _omitted, ...rest } = details as Readonly<
      Record<string, unknown>
    >;
    expect(isMusicBrainzDetails(rest)).toBe(false);
  });

  it.each([
    { ...details, mbid: 7 },
    { ...details, name: undefined },
    { ...details, genres: "jazz" },
    { ...details, genres: { 0: "jazz" } },
  ])("rejects wrong field types (%o)", (value) => {
    expect(isMusicBrainzDetails(value)).toBe(false);
  });

  it("rejects null", () => {
    expect(isMusicBrainzDetails(null)).toBe(false);
  });
});

describe("isLbListen", () => {
  it("accepts a listen with and without optional fields", () => {
    expect(isLbListen(listen)).toBe(true);
    expect(
      isLbListen({ ...listen, album: "Kind of Blue", recordingMbid: "r-1" }),
    ).toBe(true);
  });

  it.each(["listenedAt", "artist", "track"])(
    "rejects a listen without %s",
    (field) => {
      const { [field]: _omitted, ...rest } = listen as Readonly<
        Record<string, unknown>
      >;
      expect(isLbListen(rest)).toBe(false);
    },
  );

  it.each([
    { ...listen, listenedAt: "1700000000" },
    { ...listen, artist: 1 },
    { ...listen, track: null },
  ])("rejects wrong field types (%o)", (value) => {
    expect(isLbListen(value)).toBe(false);
  });

  it("rejects null", () => {
    expect(isLbListen(null)).toBe(false);
  });
});

describe("isListenArray", () => {
  it("accepts an empty array and an array of listens", () => {
    expect(isListenArray([])).toBe(true);
    expect(
      isListenArray([listen, { ...listen, track: "Freddie Freeloader" }]),
    ).toBe(true);
  });

  it("rejects an array containing one invalid listen", () => {
    expect(isListenArray([listen, { ...listen, track: 5 }])).toBe(false);
  });

  it("rejects non-arrays", () => {
    expect(isListenArray(listen)).toBe(false);
    expect(isListenArray(undefined)).toBe(false);
  });
});

describe("toHttpSourceError", () => {
  it.each<readonly [DiscogsError, HttpSourceError]>([
    [
      { type: "NotConfigured", message: "no token" },
      { type: "NotConfigured", message: "no token" },
    ],
    [
      { type: "HttpError", status: 404, message: "missing" },
      { type: "NotFoundError", message: "missing" },
    ],
    [
      { type: "HttpError", status: 503, message: "down" },
      { type: "ApiError", code: 503, message: "down" },
    ],
    [
      { type: "HttpError", status: 429, message: "slow down" },
      { type: "ApiError", code: 429, message: "slow down" },
    ],
    [
      { type: "NetworkError", message: "offline" },
      { type: "NetworkError", message: "offline" },
    ],
    [
      { type: "TimeoutError", message: "slow" },
      { type: "TimeoutError", message: "slow" },
    ],
    [
      { type: "ParseError", message: "bad json" },
      { type: "ParseError", message: "bad json" },
    ],
  ])("maps %o", (input, expected) => {
    expect(toHttpSourceError(input)).toEqual(expected);
  });
});
