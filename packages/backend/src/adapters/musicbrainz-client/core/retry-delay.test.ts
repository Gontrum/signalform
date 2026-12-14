import { describe, expect, it } from "vitest";
import { nextRetryDelay, parseRetryAfter } from "./retry-delay.js";

const NOW_MS = Date.UTC(2026, 11, 13, 12, 0, 0);

describe("parseRetryAfter", () => {
  it("converts integer seconds to milliseconds", () => {
    expect(parseRetryAfter("3", NOW_MS)).toBe(3000);
    expect(parseRetryAfter(" 120 ", NOW_MS)).toBe(120_000);
  });

  it("accepts zero seconds", () => {
    expect(parseRetryAfter("0", NOW_MS)).toBe(0);
  });

  it("converts an HTTP-date to milliseconds from now", () => {
    expect(parseRetryAfter("Sun, 13 Dec 2026 12:00:05 GMT", NOW_MS)).toBe(5000);
  });

  it("clamps an HTTP-date in the past to zero", () => {
    expect(parseRetryAfter("Sun, 13 Dec 2026 11:59:00 GMT", NOW_MS)).toBe(0);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty", ""],
    ["blank", "   "],
    ["negative", "-5"],
    ["fractional", "1.5"],
    ["garbage", "soon"],
    ["garbage with a number", "foo 1"],
    ["invalid date", "Sun, 99 Foo 2026 99:99:99 GMT"],
  ])("returns undefined for %s", (_label, header) => {
    expect(parseRetryAfter(header, NOW_MS)).toBeUndefined();
  });
});

const base = {
  minimumIntervalMs: 1100,
  baseMs: 500,
  maxRetries: 3,
  elapsedMs: 0,
  budgetMs: 10_000,
} as const;

describe("nextRetryDelay", () => {
  it("respects the MusicBrainz interval while increasing backoff", () => {
    expect(nextRetryDelay({ ...base, attempt: 0 })).toBe(1100);
    expect(nextRetryDelay({ ...base, attempt: 1 })).toBe(1100);
    expect(nextRetryDelay({ ...base, attempt: 2 })).toBe(2000);
  });

  it("uses retry-after when it exceeds the backoff", () => {
    expect(nextRetryDelay({ ...base, attempt: 1, retryAfterMs: 4000 })).toBe(
      4000,
    );
  });

  it("uses the backoff when retry-after is smaller", () => {
    expect(nextRetryDelay({ ...base, attempt: 2, retryAfterMs: 100 })).toBe(
      2000,
    );
  });

  it("gives up once attempt reaches maxRetries", () => {
    expect(nextRetryDelay({ ...base, attempt: 3 })).toBeUndefined();
    expect(
      nextRetryDelay({ ...base, attempt: 0, maxRetries: 0 }),
    ).toBeUndefined();
  });

  it("allows a delay that lands exactly on the budget", () => {
    expect(nextRetryDelay({ ...base, attempt: 2, elapsedMs: 8000 })).toBe(2000);
  });

  it("gives up when the delay would exceed the budget", () => {
    expect(
      nextRetryDelay({ ...base, attempt: 2, elapsedMs: 8001 }),
    ).toBeUndefined();
  });

  it("gives up when retry-after alone exceeds the budget", () => {
    expect(
      nextRetryDelay({ ...base, attempt: 0, retryAfterMs: 60_000 }),
    ).toBeUndefined();
  });
});
