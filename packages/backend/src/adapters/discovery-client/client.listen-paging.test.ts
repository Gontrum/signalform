import { afterEach, describe, expect, it, vi } from "vitest";
import { ok } from "@signalform/shared";
import type { LbListen } from "../listenbrainz-client/index.js";
import { createFakes, LB_USERNAME, type Fakes } from "./test-fakes.js";

const NOW = 1_800_000_000;
const PAGE_SPAN = 10_000;

const pageTimestamps = (page: number, size: number): readonly number[] => {
  const newest = NOW - 10 - page * PAGE_SPAN;
  const descending = Array.from({ length: size }, (_, index) => newest - index);
  const middle = Math.floor(size / 2);
  return [...descending.slice(middle), ...descending.slice(0, middle)];
};

const oldestOf = (page: number, size: number): number =>
  Math.min(...pageTimestamps(page, size));

const batch = (
  page: number,
  size: number,
  artistFor: (index: number) => string,
): readonly LbListen[] =>
  pageTimestamps(page, size).map((listenedAt, index) => ({
    artist: artistFor(index),
    track: `Track ${index}`,
    listenedAt,
  }));

const pagedFakes = (pages: readonly (readonly LbListen[])[]): Fakes => {
  const fakes = createFakes();
  fakes.listenBrainz.getUserTopArtists.mockResolvedValue(ok([]));
  pages.forEach((page) => {
    fakes.listenBrainz.getUserListens.mockResolvedValueOnce(ok(page));
  });
  return fakes;
};

const requestedCounts = (fakes: Fakes): readonly unknown[] =>
  fakes.listenBrainz.getUserListens.mock.calls.map((call) => call[1]);

const requestedCursors = (fakes: Fakes): readonly unknown[] =>
  fakes.listenBrainz.getUserListens.mock.calls.map((call) => call[2]);

const playcounts = async (
  fakes: Fakes,
): Promise<readonly (readonly [string, number])[]> => {
  const result = await fakes.client.getUserTopArtists(LB_USERNAME, "7day", 10);
  return result.ok
    ? result.value.map(({ name, playcount }) => [name, playcount] as const)
    : [];
};

afterEach(() => vi.useRealTimers());

describe("ListenBrainz listen history paging", () => {
  it("pages from the oldest listen of each unsorted batch and stops at a short batch", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
    const fakes = pagedFakes([
      batch(0, 100, (index) => (index < 70 ? "Low" : "Slowdive")),
      batch(1, 100, () => "Slowdive"),
      batch(2, 45, () => "Slowdive"),
    ]);

    const counts = await playcounts(fakes);

    expect(requestedCursors(fakes)).toEqual([
      undefined,
      oldestOf(0, 100) - 1,
      oldestOf(1, 100) - 1,
    ]);
    expect(requestedCounts(fakes)).toEqual([100, 100, 100]);
    expect(fakes.listenBrainz.getUserListens).toHaveBeenCalledWith(
      LB_USERNAME,
      100,
      undefined,
    );
    expect(counts).toEqual([
      ["Slowdive", 175],
      ["Low", 70],
    ]);
  });

  it("trims the last request to the 1000-listen total", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
    const artistForPage = (page: number): string =>
      page < 7 ? "Low" : page === 7 ? "Slowdive" : "Moby";
    const oversized = Array.from({ length: 9 }, (_, page) =>
      batch(page, 130, () => artistForPage(page)),
    );
    const fakes = pagedFakes(oversized);

    const counts = await playcounts(fakes);

    expect(requestedCounts(fakes)).toEqual([
      100, 100, 100, 100, 100, 100, 100, 90,
    ]);
    expect(counts).toEqual([
      ["Low", 910],
      ["Slowdive", 130],
    ]);
  });

  it("stops after ten full pages", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
    const full = Array.from({ length: 11 }, (_, page) =>
      batch(page, 100, (index) => (index < 30 ? "Low" : "Slowdive")),
    );
    const fakes = pagedFakes(full);

    const counts = await playcounts(fakes);

    expect(fakes.listenBrainz.getUserListens).toHaveBeenCalledTimes(10);
    expect(requestedCursors(fakes)[9]).toBe(oldestOf(8, 100) - 1);
    expect(counts).toEqual([
      ["Slowdive", 700],
      ["Low", 300],
    ]);
  });

  it("stops when the cursor does not move past the previous page", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
    const first = batch(0, 100, (index) => (index < 40 ? "Low" : "Slowdive"));
    const fakes = pagedFakes([first, first, batch(1, 100, () => "Low")]);

    const counts = await playcounts(fakes);

    expect(fakes.listenBrainz.getUserListens).toHaveBeenCalledTimes(2);
    expect(requestedCursors(fakes)).toEqual([undefined, oldestOf(0, 100) - 1]);
    expect(counts).toEqual([
      ["Slowdive", 120],
      ["Low", 80],
    ]);
  });
});
