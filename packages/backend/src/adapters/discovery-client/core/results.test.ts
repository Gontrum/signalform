import { describe, expect, it } from "vitest";

import type { HttpSourceError } from "../../http-source.js";
import {
  combineMisses,
  isSeedTrack,
  isTransient,
  type Miss,
  NONE,
  NOT_FOUND_CODE,
  pickRecording,
  recordingKey,
  toDiscoveryError,
} from "./results.js";

const OPEN: Miss = { kind: "open" };
const errorMiss = (error: HttpSourceError): Miss => ({ kind: "error", error });

describe("isTransient", () => {
  it.each<HttpSourceError>([
    { type: "NetworkError", message: "down" },
    { type: "TimeoutError", message: "slow" },
    { type: "RateLimitError", message: "429" },
    { type: "ApiError", code: 500, message: "boom" },
    { type: "ApiError", code: 503, message: "unavailable" },
  ])("treats $type ($message) as transient", (error) => {
    expect(isTransient(error)).toBe(true);
  });

  it.each<HttpSourceError>([
    { type: "ApiError", code: 499, message: "client" },
    { type: "ApiError", code: 404, message: "missing" },
    { type: "ApiError", code: 400, message: "bad" },
    { type: "NotFoundError", message: "nothing" },
    { type: "ParseError", message: "garbage" },
  ])("treats $type ($message) as non-transient", (error) => {
    expect(isTransient(error)).toBe(false);
  });
});

describe("toDiscoveryError", () => {
  it("adds code 6 to a NotFoundError", () => {
    expect(
      toDiscoveryError({ type: "NotFoundError", message: "gone" }),
    ).toEqual({
      type: "NotFoundError",
      code: 6,
      message: "gone",
    });
    expect(NOT_FOUND_CODE).toBe(6);
  });

  it("passes other errors through unchanged", () => {
    const error: HttpSourceError = {
      type: "ApiError",
      code: 502,
      message: "bad gateway",
    };
    expect(toDiscoveryError(error)).toBe(error);
  });
});

describe("combineMisses", () => {
  const primaryError: HttpSourceError = {
    type: "ApiError",
    code: 500,
    message: "primary",
  };
  const fallbackError: HttpSourceError = {
    type: "TimeoutError",
    message: "fallback",
  };

  it("reports CircuitOpenError when both circuits are open", () => {
    expect(combineMisses(OPEN, OPEN)).toEqual({
      type: "CircuitOpenError",
      message: "All discovery sources are unavailable (circuits open)",
    });
  });

  it("prefers the fallback error over the primary error", () => {
    expect(
      combineMisses(errorMiss(primaryError), errorMiss(fallbackError)),
    ).toEqual(fallbackError);
  });

  it("uses the fallback error when the primary circuit is open", () => {
    expect(combineMisses(OPEN, errorMiss(fallbackError))).toEqual(
      fallbackError,
    );
  });

  it("uses the primary error when the fallback had no results", () => {
    expect(combineMisses(errorMiss(primaryError), NONE)).toEqual(primaryError);
  });

  it("uses the primary error when only the fallback circuit is open", () => {
    expect(combineMisses(errorMiss(primaryError), OPEN)).toEqual(primaryError);
  });

  it("gives a NotFoundError from a source code 6", () => {
    expect(
      combineMisses(NONE, errorMiss({ type: "NotFoundError", message: "x" })),
    ).toEqual({ type: "NotFoundError", code: 6, message: "x" });
  });

  it("returns NotFoundError code 6 when neither side errored", () => {
    const expected = {
      type: "NotFoundError",
      code: 6,
      message: "No discovery results found",
    };
    expect(combineMisses(NONE, NONE)).toEqual(expected);
    expect(combineMisses(OPEN, NONE)).toEqual(expected);
    expect(combineMisses(NONE, OPEN)).toEqual(expected);
  });
});

describe("pickRecording", () => {
  const recordings = [
    {
      mbid: "wrong-artist",
      title: "Hey Jude",
      artist: "Cover Band",
      score: 100,
    },
    { mbid: "match", title: "Hey Jude!", artist: "The Beatles", score: 80 },
    { mbid: "later", title: "hey jude", artist: "Beatles", score: 70 },
  ];

  it("returns the first recording whose normalized artist and title match", () => {
    expect(pickRecording("beatles", "HEY JUDE", recordings)?.mbid).toBe(
      "match",
    );
  });

  it("returns undefined when nothing matches", () => {
    expect(pickRecording("Beatles", "Let It Be", recordings)).toBeUndefined();
  });

  it("returns undefined for an empty artist key", () => {
    expect(
      pickRecording("!!!", "", [
        { mbid: "x", title: "", artist: "", score: 100 },
      ]),
    ).toBeUndefined();
  });

  it("returns undefined for an empty title key even when the artist matches", () => {
    expect(
      pickRecording("Beatles", "?", [
        { mbid: "x", title: "", artist: "Beatles", score: 100 },
      ]),
    ).toBeUndefined();
  });
});

describe("recordingKey", () => {
  it("joins normalized artist and track with a NUL separator", () => {
    expect(recordingKey("The Beatles", "Hey Jude!")).toBe(
      "beatles\u0000hey jude",
    );
  });

  it("returns an empty key when the artist normalizes to empty", () => {
    expect(recordingKey("...", "Hey Jude")).toBe("");
  });

  it("returns an empty key when the track normalizes to empty", () => {
    expect(recordingKey("Beatles", " ")).toBe("");
  });
});

describe("isSeedTrack", () => {
  const isSeed = isSeedTrack("The Beatles", "Hey Jude");

  it("matches the seed after normalization", () => {
    expect(isSeed({ artist: "beatles", name: "HEY JUDE!" })).toBe(true);
  });

  it("rejects a different track by the same artist", () => {
    expect(isSeed({ artist: "Beatles", name: "Let It Be" })).toBe(false);
  });

  it("rejects the same title by a different artist", () => {
    expect(isSeed({ artist: "Wilson Pickett", name: "Hey Jude" })).toBe(false);
  });
});
