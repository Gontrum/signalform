import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ok } from "@signalform/shared";
import { createFakes, failWith, networkError } from "./test-fakes.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const GENRES = [
  "witch house",
  "hip hop",
  "trip hop",
  "hop",
  "jazz",
  "hopecore",
  "hip-hop soul",
] as const;

describe("createDiscoveryClient searchTags", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ranks MusicBrainz genres against the query", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.getGenreNames.mockResolvedValue(ok(GENRES));

    const result = await client.searchTags("hop", 4);

    expect(result.ok && result.value.map((tag) => tag.name)).toEqual([
      "hop",
      "hopecore",
      "hip hop",
      "trip hop",
    ]);
    expect(result.ok && result.value[0]).toEqual({
      name: "hop",
      count: 0,
      url: "https://musicbrainz.org/search?type=genre&query=hop",
    });
  });

  it("defaults the limit to 10", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.getGenreNames.mockResolvedValue(
      ok(Array.from({ length: 15 }, (_, i) => `rock ${String(i)}`)),
    );

    const result = await client.searchTags("rock");

    expect(result.ok && result.value).toHaveLength(10);
  });

  it("fetches the genre list once across calls", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.getGenreNames.mockResolvedValue(ok(GENRES));

    await client.searchTags("hop", 5);
    const second = await client.searchTags("jazz", 5);

    expect(musicBrainz.getGenreNames).toHaveBeenCalledTimes(1);
    expect(second.ok && second.value.map((tag) => tag.name)).toEqual(["jazz"]);
  });

  it("refetches the genre list after seven days", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.getGenreNames
      .mockResolvedValueOnce(ok(GENRES))
      .mockResolvedValueOnce(ok(["hopepunk"]));

    await client.searchTags("hop", 5);
    vi.advanceTimersByTime(7 * DAY_MS - 1);
    await client.searchTags("hop", 5);
    expect(musicBrainz.getGenreNames).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    const refreshed = await client.searchTags("hop", 5);

    expect(musicBrainz.getGenreNames).toHaveBeenCalledTimes(2);
    expect(refreshed.ok && refreshed.value.map((tag) => tag.name)).toEqual([
      "hopepunk",
    ]);
  });

  it("maps a MusicBrainz error and does not cache it", async () => {
    const { client, musicBrainz, onSourceError } = createFakes();
    musicBrainz.getGenreNames
      .mockImplementationOnce(failWith(networkError))
      .mockResolvedValueOnce(ok(GENRES));

    const first = await client.searchTags("hop", 5);
    const second = await client.searchTags("hop", 1);

    expect(first).toEqual({ ok: false, error: networkError });
    expect(onSourceError).toHaveBeenCalledWith(
      "musicbrainz",
      "searchTags",
      networkError,
    );
    expect(musicBrainz.getGenreNames).toHaveBeenCalledTimes(2);
    expect(second.ok && second.value.map((tag) => tag.name)).toEqual(["hop"]);
  });

  it("returns an empty list when no genre matches", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.getGenreNames.mockResolvedValue(ok(GENRES));

    const result = await client.searchTags("polka", 5);

    expect(result).toEqual(ok([]));
  });
});
