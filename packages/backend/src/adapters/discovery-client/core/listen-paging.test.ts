import { describe, expect, it } from "vitest";
import type { LbListen } from "../../listenbrainz-client/index.js";
import {
  firstListenPage,
  nextListenPage,
  type ListenPageLimits,
  type ListenPageRequest,
} from "./listen-paging.js";

const LIMITS: ListenPageLimits = {
  maxListens: 1000,
  maxPages: 10,
  pageSize: 100,
};

const listens = (timestamps: readonly number[]): readonly LbListen[] =>
  timestamps.map((listenedAt, index) => ({
    listenedAt,
    artist: `Artist ${index}`,
    track: `Track ${index}`,
  }));

const fullBatch = (newest: number, size = 100): readonly LbListen[] =>
  listens(Array.from({ length: size }, (_, index) => newest - index));

const request = (
  overrides: Readonly<Partial<ListenPageRequest>> = {},
): ListenPageRequest => ({
  page: 0,
  count: 100,
  maxTs: undefined,
  ...overrides,
});

describe("firstListenPage", () => {
  it("requests a full page without cursor", () => {
    expect(firstListenPage(LIMITS)).toEqual({
      done: false,
      next: { page: 0, count: 100, maxTs: undefined },
    });
  });

  it("caps the first count at maxListens", () => {
    expect(firstListenPage({ ...LIMITS, maxListens: 30 })).toEqual({
      done: false,
      next: { page: 0, count: 30, maxTs: undefined },
    });
  });

  it("is done when no listens or pages are allowed", () => {
    expect(firstListenPage({ ...LIMITS, maxListens: 0 })).toEqual({
      done: true,
    });
    expect(firstListenPage({ ...LIMITS, maxPages: 0 })).toEqual({ done: true });
  });
});

describe("nextListenPage", () => {
  it("sets the cursor to the oldest listen minus one for an unsorted batch", () => {
    const timestamps = [
      500,
      900,
      120,
      700,
      300,
      ...Array.from({ length: 95 }, (_, index) => 1000 + index),
    ];
    const step = nextListenPage(request(), listens(timestamps), 100, LIMITS);
    expect(step).toEqual({
      done: false,
      next: { page: 1, count: 100, maxTs: 119 },
    });
  });

  it("stops when the cursor does not move below the previous maxTs", () => {
    const current = request({ page: 2, maxTs: 5000 });
    expect(nextListenPage(current, fullBatch(5100), 300, LIMITS)).toEqual({
      done: true,
    });
    expect(nextListenPage(current, fullBatch(5099), 300, LIMITS)).toEqual({
      done: true,
    });
  });

  it("continues when the oldest listen is just below the previous maxTs", () => {
    const current = request({ page: 2, maxTs: 5000 });
    expect(nextListenPage(current, fullBatch(5098), 300, LIMITS)).toEqual({
      done: false,
      next: { page: 3, count: 100, maxTs: 4998 },
    });
  });

  it("stops on a batch shorter than requested", () => {
    expect(nextListenPage(request(), fullBatch(5000, 99), 99, LIMITS)).toEqual({
      done: true,
    });
  });

  it("stops on an empty batch", () => {
    expect(nextListenPage(request({ maxTs: 10 }), [], 400, LIMITS)).toEqual({
      done: true,
    });
  });

  it("trims the last request to the remaining total", () => {
    const current = request({ page: 8, maxTs: 9000 });
    expect(nextListenPage(current, fullBatch(8000), 950, LIMITS)).toEqual({
      done: false,
      next: { page: 9, count: 50, maxTs: 7900 },
    });
  });

  it("stops once the total cap is reached", () => {
    const current = request({ page: 5, maxTs: 9000 });
    expect(nextListenPage(current, fullBatch(8000), 1000, LIMITS)).toEqual({
      done: true,
    });
  });

  it("stops at exactly maxPages", () => {
    const limits = { ...LIMITS, maxListens: 10_000 };
    expect(
      nextListenPage(
        request({ page: 8, maxTs: 9000 }),
        fullBatch(8000),
        900,
        limits,
      ),
    ).toEqual({ done: false, next: { page: 9, count: 100, maxTs: 7900 } });
    expect(
      nextListenPage(
        request({ page: 9, maxTs: 9000 }),
        fullBatch(8000),
        1000,
        limits,
      ),
    ).toEqual({ done: true });
  });
});
