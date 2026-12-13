import { describe, expect, it } from "vitest";
import { ok } from "@signalform/shared";
import {
  RADIOHEAD_MBID,
  createFakes,
  failWith,
  networkError,
} from "./test-fakes.js";

const relatedArtists = [
  { id: 1, name: "Portishead", link: "https://www.deezer.com/artist/1" },
  { id: 2, name: "Massive Attack", link: "https://www.deezer.com/artist/2" },
  { id: 3, name: "Björk", link: "https://www.deezer.com/artist/3" },
  { id: 4, name: "Low", link: "https://www.deezer.com/artist/4" },
];

describe("createDiscoveryClient fallback", () => {
  it("getSimilarArtists falls back to Deezer with position-based matches when LB errors", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getSimilarArtists.mockImplementation(
      failWith({ type: "ApiError", code: 503, message: "down" }),
    );
    deezer.getRelatedArtists.mockResolvedValue(ok(relatedArtists));

    const result = await client.getSimilarArtists("Radiohead", 4);

    expect(deezer.getRelatedArtists).toHaveBeenCalledWith(399, 4);
    expect(result).toEqual(
      ok([
        {
          name: "Portishead",
          match: 1,
          url: "https://www.deezer.com/artist/1",
        },
        {
          name: "Massive Attack",
          match: 0.75,
          url: "https://www.deezer.com/artist/2",
        },
        { name: "Björk", match: 0.5, url: "https://www.deezer.com/artist/3" },
        { name: "Low", match: 0.25, url: "https://www.deezer.com/artist/4" },
      ]),
    );
  });

  it("falls back when MusicBrainz cannot resolve the artist name", async () => {
    const { client, musicBrainz, listenBrainz, deezer } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(
      ok([{ mbid: "x", name: "Radio Head Tribute", score: 60 }]),
    );
    deezer.getRelatedArtists.mockResolvedValue(ok(relatedArtists));

    const result = await client.getSimilarArtists("Radiohead");

    expect(listenBrainz.getSimilarArtists).not.toHaveBeenCalled();
    expect(result.ok && result.value[0]?.name).toBe("Portishead");
  });

  it("falls back when the primary returns an empty list", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getSimilarArtists.mockResolvedValue(ok([]));
    deezer.getRelatedArtists.mockResolvedValue(ok(relatedArtists));

    const result = await client.getSimilarArtists("Radiohead");

    expect(deezer.getRelatedArtists).toHaveBeenCalledTimes(1);
    expect(result.ok && result.value).toHaveLength(4);
  });

  it("getSimilarTracks excludes the seed from the Deezer radio and maps durations", async () => {
    const { client, musicBrainz, deezer } = createFakes();
    musicBrainz.searchRecording.mockResolvedValue(ok([]));
    deezer.getArtistRadio.mockResolvedValue(
      ok([
        {
          id: 10,
          title: "Creep",
          artistName: "Radiohead",
          durationSec: 238,
          rank: 1,
          link: "https://www.deezer.com/track/10",
        },
        {
          id: 11,
          title: "Glory Box",
          artistName: "Portishead",
          durationSec: 0,
          rank: 1,
          link: "https://www.deezer.com/track/11",
        },
        {
          id: 12,
          title: "Teardrop",
          artistName: "Massive Attack",
          durationSec: 330,
          rank: 1,
          link: "https://www.deezer.com/track/12",
        },
      ]),
    );

    const result = await client.getSimilarTracks("radiohead", "CREEP", 3);

    expect(deezer.getArtistRadio).toHaveBeenCalledWith(399, 3);
    expect(result).toEqual(
      ok([
        {
          name: "Glory Box",
          artist: "Portishead",
          match: 1,
          duration: undefined,
          url: "https://www.deezer.com/track/11",
        },
        {
          name: "Teardrop",
          artist: "Massive Attack",
          match: 0.5,
          duration: 330,
          url: "https://www.deezer.com/track/12",
        },
      ]),
    );
  });

  it("getSimilarTracks ignores a same-artist recording whose title differs, even at score 100", async () => {
    const { client, musicBrainz, listenBrainz, deezer } = createFakes();
    musicBrainz.searchRecording.mockResolvedValue(
      ok([
        { mbid: "rec-studio", title: "Creep", artist: "Radiohead", score: 100 },
      ]),
    );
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

    const result = await client.getSimilarTracks("Radiohead", "Creep (Live)");

    expect(listenBrainz.getSimilarRecordings).not.toHaveBeenCalled();
    expect(deezer.getArtistRadio).toHaveBeenCalledTimes(1);
    expect(result.ok && result.value[0]?.url).toBe(
      "https://www.deezer.com/track/11",
    );
  });

  it("getSimilarTracks never matches punctuation-only titles to each other", async () => {
    const { client, musicBrainz, listenBrainz, deezer } = createFakes();
    musicBrainz.searchRecording.mockResolvedValue(
      ok([{ mbid: "rec-bang", title: "!!!", artist: "Radiohead", score: 100 }]),
    );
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

    expect(listenBrainz.getSimilarRecordings).not.toHaveBeenCalled();
    expect(deezer.getArtistRadio).toHaveBeenCalledTimes(1);
    expect(result.ok && result.value[0]?.url).toBe(
      "https://www.deezer.com/track/11",
    );
  });

  it("getSimilarTracks never matches punctuation-only artists to each other", async () => {
    const { client, musicBrainz, listenBrainz } = createFakes();
    musicBrainz.searchRecording.mockResolvedValue(
      ok([{ mbid: "rec-dots", title: "Creep", artist: "...", score: 100 }]),
    );

    await client.getSimilarTracks("!!!", "Creep");

    expect(listenBrainz.getSimilarRecordings).not.toHaveBeenCalled();
  });

  it("getArtistTopTracks falls back to ListenBrainz listen counts", async () => {
    const { client, deezer, listenBrainz } = createFakes();
    deezer.searchArtists.mockImplementation(failWith(networkError));
    listenBrainz.getTopRecordingsForArtist.mockResolvedValue(
      ok([
        {
          mbid: "r1",
          name: "Creep",
          artist: "Radiohead",
          listenCount: 5000,
          userCount: 900,
        },
        {
          mbid: "r2",
          name: "Reckoner",
          artist: "Radiohead",
          listenCount: 3000,
          userCount: 700,
        },
      ]),
    );

    const result = await client.getArtistTopTracks("Radiohead", 1);

    expect(listenBrainz.getTopRecordingsForArtist).toHaveBeenCalledWith(
      RADIOHEAD_MBID,
    );
    expect(result).toEqual(
      ok([
        {
          name: "Creep",
          artist: "Radiohead",
          mbid: "r1",
          playcount: 5000,
          listeners: 900,
          url: "https://musicbrainz.org/recording/r1",
        },
      ]),
    );
  });

  it("getArtistTopAlbums falls back to ListenBrainz release groups", async () => {
    const { client, deezer, listenBrainz } = createFakes();
    deezer.getArtistAlbums.mockResolvedValue(ok([]));
    listenBrainz.getTopReleaseGroupsForArtist.mockResolvedValue(
      ok([
        {
          mbid: "rg1",
          name: "OK Computer",
          artist: "Radiohead",
          listenCount: 42,
        },
        { mbid: "rg2", name: "Kid A", artist: "Radiohead", listenCount: 21 },
      ]),
    );

    const result = await client.getArtistTopAlbums("Radiohead", 1);

    expect(result).toEqual(
      ok([
        {
          name: "OK Computer",
          artist: "Radiohead",
          mbid: "rg1",
          playcount: 42,
          url: "https://musicbrainz.org/release-group/rg1",
        },
      ]),
    );
  });
});

describe("createDiscoveryClient error results", () => {
  it("returns the fallback's error when both sources fail", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getSimilarArtists.mockImplementation(
      failWith({ type: "ApiError", code: 500, message: "boom" }),
    );
    deezer.getRelatedArtists.mockImplementation(
      failWith({ type: "TimeoutError", message: "slow" }),
    );

    const result = await client.getSimilarArtists("Radiohead");

    expect(result).toEqual({
      ok: false,
      error: { type: "TimeoutError", message: "slow" },
    });
  });

  it("returns the primary's error when the fallback only finds nothing", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getSimilarArtists.mockImplementation(
      failWith({ type: "ApiError", code: 502, message: "bad gateway" }),
    );
    deezer.getRelatedArtists.mockResolvedValue(ok([]));

    const result = await client.getSimilarArtists("Radiohead");

    expect(result).toEqual({
      ok: false,
      error: { type: "ApiError", code: 502, message: "bad gateway" },
    });
  });

  it("returns NotFoundError code 6 when the name resolves nowhere", async () => {
    const { client, musicBrainz, deezer } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(ok([]));
    deezer.searchArtists.mockImplementation(
      failWith({ type: "NotFoundError", message: "no data" }),
    );

    const result = await client.getArtistTopAlbums("Nobody");

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatchObject({
      type: "NotFoundError",
      code: 6,
    });
  });
});

describe("createDiscoveryClient circuit breakers", () => {
  it("skips the primary after 5 qualifying failures and goes straight to the fallback", async () => {
    const { client, musicBrainz, deezer } = createFakes();
    musicBrainz.searchArtist.mockImplementation(failWith(networkError));
    deezer.getRelatedArtists.mockResolvedValue(ok(relatedArtists));

    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getSimilarArtists("Radiohead")),
      Promise.resolve<unknown>(undefined),
    );
    const result = await client.getSimilarArtists("Radiohead");

    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(5);
    expect(result.ok && result.value[0]?.name).toBe("Portishead");
  });

  it("opens the breaker after 5 upstream 5xx API errors", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getSimilarArtists.mockImplementation(
      failWith({ type: "ApiError", code: 502, message: "bad gateway" }),
    );
    deezer.getRelatedArtists.mockResolvedValue(ok(relatedArtists));

    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getSimilarArtists("Radiohead")),
      Promise.resolve<unknown>(undefined),
    );
    const result = await client.getSimilarArtists("Radiohead");

    expect(listenBrainz.getSimilarArtists).toHaveBeenCalledTimes(5);
    expect(deezer.getRelatedArtists).toHaveBeenCalledTimes(6);
    expect(result.ok && result.value[0]?.name).toBe("Portishead");
  });

  it("does not count 4xx API errors towards the breaker", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getSimilarArtists.mockImplementation(
      failWith({ type: "ApiError", code: 400, message: "bad request" }),
    );

    await [1, 2, 3, 4, 5, 6].reduce(
      (chain) => chain.then(() => client.getSimilarArtists("Radiohead")),
      Promise.resolve<unknown>(undefined),
    );

    expect(listenBrainz.getSimilarArtists).toHaveBeenCalledTimes(6);
  });

  it("does not count not-found errors towards the breaker", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getSimilarArtists.mockImplementation(
      failWith({ type: "NotFoundError", message: "no data" }),
    );

    await [1, 2, 3, 4, 5, 6].reduce(
      (chain) => chain.then(() => client.getSimilarArtists("Radiohead")),
      Promise.resolve<unknown>(undefined),
    );

    expect(listenBrainz.getSimilarArtists).toHaveBeenCalledTimes(6);
  });

  it("returns CircuitOpenError without calling anything when both sources are open", async () => {
    const { client, musicBrainz, deezer } = createFakes();
    musicBrainz.searchArtist.mockImplementation(failWith(networkError));
    deezer.searchArtists.mockImplementation(failWith(networkError));

    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getSimilarArtists("Radiohead")),
      Promise.resolve<unknown>(undefined),
    );
    const result = await client.getSimilarArtists("Radiohead");

    expect(musicBrainz.searchArtist).toHaveBeenCalledTimes(5);
    expect(deezer.searchArtists).toHaveBeenCalledTimes(5);
    expect(!result.ok && result.error.type).toBe("CircuitOpenError");
  });
});
