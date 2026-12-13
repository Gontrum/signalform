import { describe, expect, it } from "vitest";
import { ok } from "@signalform/shared";
import { RADIOHEAD_MBID, createFakes, failWith } from "./test-fakes.js";

describe("createDiscoveryClient primary sources", () => {
  it("getSimilarArtists maps ListenBrainz scores relative to the max and sorts before the limit", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getSimilarArtists.mockResolvedValue(
      ok([
        { mbid: "mb-low", name: "Low", score: 1242 },
        { mbid: "mb-portishead", name: "Portishead", score: 11156 },
        { mbid: "mb-thom", name: "Thom Yorke", score: 10587 },
      ]),
    );

    const result = await client.getSimilarArtists("Radiohead");

    expect(listenBrainz.getSimilarArtists).toHaveBeenCalledWith(RADIOHEAD_MBID);
    expect(deezer.searchArtists).not.toHaveBeenCalled();
    expect(result).toEqual(
      ok([
        {
          name: "Portishead",
          mbid: "mb-portishead",
          match: 1,
          url: "https://listenbrainz.org/artist/mb-portishead/",
        },
        {
          name: "Thom Yorke",
          mbid: "mb-thom",
          match: 0.949,
          url: "https://listenbrainz.org/artist/mb-thom/",
        },
        {
          name: "Low",
          mbid: "mb-low",
          match: 0.111,
          url: "https://listenbrainz.org/artist/mb-low/",
        },
      ]),
    );
  });

  it("getSimilarArtists keeps the highest scores when the limit cuts", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getSimilarArtists.mockResolvedValue(
      ok([
        { mbid: "mb-low", name: "Low", score: 1242 },
        { mbid: "mb-portishead", name: "Portishead", score: 11156 },
        { mbid: "mb-thom", name: "Thom Yorke", score: 10587 },
      ]),
    );

    const result = await client.getSimilarArtists("Radiohead", 2);

    expect(result.ok && result.value.map((a) => a.name)).toEqual([
      "Portishead",
      "Thom Yorke",
    ]);
  });

  it("getSimilarTracks requires the recording artist to match and maps LB scores", async () => {
    const { client, musicBrainz, listenBrainz } = createFakes();
    musicBrainz.searchRecording.mockResolvedValue(
      ok([
        {
          mbid: "rec-stp",
          title: "Creep",
          artist: "Stone Temple Pilots",
          score: 100,
        },
        { mbid: "rec-creep", title: "Creep", artist: "Radiohead", score: 98 },
      ]),
    );
    listenBrainz.getSimilarRecordings.mockResolvedValue(
      ok([
        { mbid: "r1", name: "Karma Police", artist: "Radiohead", score: 40 },
        { mbid: "r2", name: "Glory Box", artist: "Portishead", score: 200 },
      ]),
    );

    const result = await client.getSimilarTracks("Radiohead", "Creep");

    expect(musicBrainz.searchRecording).toHaveBeenCalledWith(
      "Radiohead",
      "Creep",
    );
    expect(listenBrainz.getSimilarRecordings).toHaveBeenCalledWith("rec-creep");
    expect(result).toEqual(
      ok([
        {
          name: "Glory Box",
          artist: "Portishead",
          mbid: "r2",
          match: 1,
          url: "https://musicbrainz.org/recording/r2",
        },
        {
          name: "Karma Police",
          artist: "Radiohead",
          mbid: "r1",
          match: 0.2,
          url: "https://musicbrainz.org/recording/r1",
        },
      ]),
    );
    expect(result.ok && result.value[0]?.duration).toBeUndefined();
  });

  it("getArtistTopTracks maps Deezer rank to playcount and passes the limit", async () => {
    const { client, deezer, listenBrainz } = createFakes();
    deezer.getArtistTopTracks.mockResolvedValue(
      ok([
        {
          id: 11,
          title: "Creep",
          artistName: "Radiohead",
          durationSec: 238,
          rank: 912345,
          link: "https://www.deezer.com/track/11",
        },
        {
          id: 12,
          title: "No Surprises",
          artistName: "Radiohead",
          durationSec: 229,
          rank: 801234,
          link: "https://www.deezer.com/track/12",
        },
        {
          id: 13,
          title: "Reckoner",
          artistName: "Radiohead",
          durationSec: 290,
          rank: 700000,
          link: "https://www.deezer.com/track/13",
        },
      ]),
    );

    const result = await client.getArtistTopTracks("Radiohead", 2);

    expect(deezer.getArtistTopTracks).toHaveBeenCalledWith(399, 2);
    expect(listenBrainz.getTopRecordingsForArtist).not.toHaveBeenCalled();
    expect(result).toEqual(
      ok([
        {
          name: "Creep",
          artist: "Radiohead",
          playcount: 912345,
          listeners: 0,
          url: "https://www.deezer.com/track/11",
        },
        {
          name: "No Surprises",
          artist: "Radiohead",
          playcount: 801234,
          listeners: 0,
          url: "https://www.deezer.com/track/12",
        },
      ]),
    );
  });

  it("uses the last.fm default limit of 50 when none is given", async () => {
    const { client, deezer } = createFakes();
    deezer.getArtistTopTracks.mockResolvedValue(ok([]));

    await client.getArtistTopTracks("Radiohead");

    expect(deezer.getArtistTopTracks).toHaveBeenCalledWith(399, 50);
  });

  it("getArtistTopAlbums ranks Deezer albums by fans, dropping singles and weaker duplicates", async () => {
    const { client, deezer } = createFakes();
    deezer.getArtistAlbums.mockResolvedValue(
      ok([
        {
          id: 1,
          title: "OK Computer",
          link: "https://www.deezer.com/album/1",
          fans: 5000,
          recordType: "album",
        },
        {
          id: 2,
          title: "Creep",
          link: "https://www.deezer.com/album/2",
          fans: 90000,
          recordType: "single",
        },
        {
          id: 3,
          title: "Kid A",
          link: "https://www.deezer.com/album/3",
          fans: 3000,
          recordType: "album",
        },
        {
          id: 4,
          title: "In Rainbows",
          link: "https://www.deezer.com/album/4",
          fans: 7000,
          recordType: "album",
        },
        {
          id: 5,
          title: "OK Computer",
          link: "https://www.deezer.com/album/5",
          fans: 8000,
          recordType: "album",
        },
      ]),
    );

    const result = await client.getArtistTopAlbums("radiohead", 2);

    expect(deezer.getArtistAlbums).toHaveBeenCalledWith(399, 100);
    expect(result).toEqual(
      ok([
        {
          name: "OK Computer",
          artist: "Radiohead",
          playcount: 8000,
          url: "https://www.deezer.com/album/5",
        },
        {
          name: "In Rainbows",
          artist: "Radiohead",
          playcount: 7000,
          url: "https://www.deezer.com/album/4",
        },
      ]),
    );
  });
});

describe("createDiscoveryClient onSourceError", () => {
  it("reports the failing source, method and error", async () => {
    const { client, listenBrainz, onSourceError } = createFakes();
    const apiError = { type: "ApiError", code: 503, message: "down" } as const;
    listenBrainz.getSimilarArtists.mockImplementation(failWith(apiError));

    await client.getSimilarArtists("Radiohead");

    expect(onSourceError).toHaveBeenCalledWith(
      "listenbrainz",
      "getSimilarArtists",
      apiError,
    );
  });

  it("does not report not-found or empty results as source errors", async () => {
    const { client, musicBrainz, deezer, onSourceError } = createFakes();
    musicBrainz.searchArtist.mockImplementation(
      failWith({ type: "NotFoundError", message: "no artist" }),
    );
    deezer.searchArtists.mockResolvedValue(ok([]));

    await client.getSimilarArtists("Nobody");

    expect(onSourceError).not.toHaveBeenCalled();
  });
});
