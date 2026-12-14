import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ok } from "@signalform/shared";
import { createFakes, failWith, networkError } from "./test-fakes.js";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("createDiscoveryClient name resolution cache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reuses the MBID for a differently cased and accented spelling", async () => {
    const { client, musicBrainz, listenBrainz } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(
      ok([{ mbid: "mb-sigur", name: "Sigur Rós", score: 100 }]),
    );

    await client.getSimilarArtists("Sigur Rós");
    await client.getSimilarArtists("SIGUR ROS");

    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(1);
    expect(listenBrainz.getSimilarArtists).toHaveBeenNthCalledWith(
      2,
      "mb-sigur",
    );
  });

  it("shares the Deezer artist id across methods", async () => {
    const { client, deezer } = createFakes();

    await client.getArtistTopTracks("Radiohead");
    await client.getArtistTopAlbums("radiohead");

    expect(deezer.searchArtists).toHaveBeenCalledTimes(1);
    expect(deezer.getArtistAlbums).toHaveBeenCalledWith(399, 100);
  });

  it("caches the recording MBID per artist and track", async () => {
    const { client, musicBrainz, listenBrainz } = createFakes();
    musicBrainz.searchRecording.mockResolvedValue(
      ok([{ mbid: "rec-1", title: "Creep", artist: "Radiohead", score: 100 }]),
    );

    await client.getSimilarTracks("Radiohead", "Creep");
    await client.getSimilarTracks("radiohead", "creep");
    await client.getSimilarTracks("Radiohead", "Karma Police");

    expect(musicBrainz.searchRecording).toHaveBeenCalledTimes(2);
    expect(listenBrainz.getSimilarRecordings).toHaveBeenNthCalledWith(
      2,
      "rec-1",
    );
  });

  it("caches unresolvable names so neither search is repeated", async () => {
    const { client, musicBrainz, deezer } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(ok([]));
    deezer.searchArtists.mockResolvedValue(ok([]));

    await client.getSimilarArtists("Nobody");
    const second = await client.getSimilarArtists("Nobody");

    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(1);
    expect(deezer.searchArtists).toHaveBeenCalledTimes(1);
    expect(!second.ok && second.error).toMatchObject({
      type: "NotFoundError",
      code: 6,
    });
  });

  it("does not cache transient errors", async () => {
    const { client, musicBrainz, listenBrainz } = createFakes();
    musicBrainz.searchArtist.mockImplementationOnce(failWith(networkError));

    await client.getSimilarArtists("Radiohead");
    await client.getSimilarArtists("Radiohead");

    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(2);
    expect(listenBrainz.getSimilarArtists).toHaveBeenCalledTimes(1);
  });

  it("bypasses the cache for names that normalize to an empty key", async () => {
    const { client, musicBrainz, deezer } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(
      ok([{ mbid: "mb-dots", name: "...", score: 100 }]),
    );

    await client.getSimilarArtists("...");
    await client.getSimilarArtists("!!!");
    await client.getSimilarTracks("Radiohead", "???");
    await client.getSimilarTracks("Radiohead", "???");

    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(2);
    expect(musicBrainz.searchRecording).not.toHaveBeenCalled();
    expect(deezer.searchArtists).toHaveBeenCalledTimes(3);
  });

  it("skips the MusicBrainz recording search when the key is empty", async () => {
    const { client, musicBrainz, listenBrainz, deezer } = createFakes();
    deezer.getArtistRadio.mockResolvedValue(
      ok([
        {
          id: 11,
          title: "Glory Box",
          artistName: "Portishead",
          durationSec: 300,
          rank: 1,
          link: "https://www.deezer.com/track/11",
        },
      ]),
    );

    const result = await client.getSimilarTracks("Radiohead", "???");

    expect(musicBrainz.searchRecording).not.toHaveBeenCalled();
    expect(listenBrainz.getSimilarRecordings).not.toHaveBeenCalled();
    expect(deezer.getArtistRadio).toHaveBeenCalledTimes(1);
    expect(result.ok && result.value[0]?.url).toBe(
      "https://www.deezer.com/track/11",
    );
  });

  it("re-resolves a positive entry after 90 days", async () => {
    const { client, musicBrainz } = createFakes();

    await client.getSimilarArtists("Radiohead");
    vi.advanceTimersByTime(90 * DAY_MS - 1);
    await client.getSimilarArtists("Radiohead");
    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await client.getSimilarArtists("Radiohead");
    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(2);
  });

  it("re-resolves a negative entry after 1 day", async () => {
    const { client, musicBrainz, deezer } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(ok([]));
    deezer.searchArtists.mockResolvedValue(ok([]));

    await client.getSimilarArtists("Nobody");
    vi.advanceTimersByTime(DAY_MS - 1);
    await client.getSimilarArtists("Nobody");
    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await client.getSimilarArtists("Nobody");
    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(2);
  });
});
