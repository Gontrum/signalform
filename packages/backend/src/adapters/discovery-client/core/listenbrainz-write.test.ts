import { err, ok } from "@signalform/shared";
import { describe, expect, it } from "vitest";

import type { HttpSourceError } from "../../http-source.js";
import {
  durationMs,
  toSubmissionTrack,
  toWriteResult,
} from "./listenbrainz-write.js";

describe("durationMs", () => {
  it("converts seconds to milliseconds", () => {
    expect(durationMs(215)).toBe(215_000);
    expect(durationMs(1)).toBe(1000);
  });

  it("returns undefined for zero, negative and missing durations", () => {
    expect(durationMs(0)).toBeUndefined();
    expect(durationMs(-5)).toBeUndefined();
    expect(durationMs(undefined)).toBeUndefined();
    expect(durationMs()).toBeUndefined();
  });
});

describe("toSubmissionTrack", () => {
  it("maps artist, track and duration in ms", () => {
    expect(
      toSubmissionTrack({ artist: "Low", track: "Words", duration: 180 }),
    ).toEqual({ artist: "Low", track: "Words", durationMs: 180_000 });
  });

  it("omits durationMs when duration is missing or not positive", () => {
    const withoutDuration = toSubmissionTrack({
      artist: "Low",
      track: "Words",
    });
    expect(withoutDuration).toEqual({ artist: "Low", track: "Words" });
    expect("durationMs" in withoutDuration).toBe(false);

    const zero = toSubmissionTrack({
      artist: "Low",
      track: "Words",
      duration: 0,
    });
    expect("durationMs" in zero).toBe(false);
  });

  it("does not carry over unrelated fields such as album or duration", () => {
    const params = {
      artist: "Low",
      track: "Words",
      album: "I Could Live in Hope",
      duration: 60,
    };
    expect(toSubmissionTrack(params)).toEqual({
      artist: "Low",
      track: "Words",
      durationMs: 60_000,
    });
  });
});

describe("toWriteResult", () => {
  it("passes an ok result through unchanged", () => {
    expect(toWriteResult(ok("mbid-1"))).toEqual(ok("mbid-1"));
  });

  it("keeps an api error's code and message", () => {
    const error: HttpSourceError = {
      type: "ApiError",
      code: 401,
      message: "Invalid token",
    };
    expect(toWriteResult(err(error))).toEqual(
      err({ type: "ApiError", code: 401, message: "Invalid token" }),
    );
  });

  it("maps a not-found error to the last.fm not-found code", () => {
    const error: HttpSourceError = {
      type: "NotFoundError",
      message: "missing recording",
    };
    expect(toWriteResult(err(error))).toEqual(
      err({ type: "NotFoundError", code: 6, message: "missing recording" }),
    );
  });
});
