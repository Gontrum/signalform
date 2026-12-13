import { describe, expect, it } from "vitest";
import { ok } from "@signalform/shared";
import {
  createFakes,
  failWith,
  LB_USERNAME,
  networkError,
} from "./test-fakes.js";

const MBID_A = "1a2b3c4d-0000-4000-8000-00000000000a";
const MBID_B = "1a2b3c4d-0000-4000-8000-00000000000b";
const MBID_C = "1a2b3c4d-0000-4000-8000-00000000000c";
const MBID_D = "1a2b3c4d-0000-4000-8000-00000000000d";

describe("createDiscoveryClient getUserTopArtists", () => {
  it("queries the configured ListenBrainz user with the mapped range and maps playcounts", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserTopArtists.mockResolvedValue(
      ok([
        { name: "Portishead", listenCount: 12 },
        { name: "Radiohead", mbid: MBID_A, listenCount: 40 },
      ]),
    );

    const result = await client.getUserTopArtists("lastfm-user", "7day", 10);

    expect(listenBrainz.getUserTopArtists).toHaveBeenCalledWith(
      LB_USERNAME,
      "week",
      10,
    );
    expect(result).toEqual(
      ok([
        {
          name: "Radiohead",
          mbid: MBID_A,
          playcount: 40,
          url: `https://musicbrainz.org/artist/${MBID_A}`,
        },
        {
          name: "Portishead",
          mbid: undefined,
          playcount: 12,
          url: "https://listenbrainz.org/search/?search_term=Portishead&search_type=artist",
        },
      ]),
    );
  });

  it("maps an omitted period to all_time", async () => {
    const { client, listenBrainz } = createFakes();

    await client.getUserTopArtists("lastfm-user");

    expect(listenBrainz.getUserTopArtists).toHaveBeenCalledWith(
      LB_USERNAME,
      "all_time",
      50,
    );
  });

  it("returns ok([]) without calling ListenBrainz when no username is configured", async () => {
    const { client, listenBrainz } = createFakes({});

    const result = await client.getUserTopArtists("lastfm-user", "overall");

    expect(result).toEqual(ok([]));
    expect(listenBrainz.getUserTopArtists).not.toHaveBeenCalled();
  });

  it("returns an error result and reports the source error when ListenBrainz fails", async () => {
    const { client, listenBrainz, onSourceError } = createFakes();
    listenBrainz.getUserTopArtists.mockImplementation(failWith(networkError));

    const result = await client.getUserTopArtists("lastfm-user", "overall");

    expect(result).toEqual({ ok: false, error: networkError });
    expect(onSourceError).toHaveBeenCalledWith(
      "listenbrainz",
      "getUserTopArtists",
      networkError,
    );
  });

  it("short-circuits once the ListenBrainz breaker is open", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserTopArtists.mockImplementation(failWith(networkError));
    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getUserTopArtists("u", "overall")),
      Promise.resolve<unknown>(undefined),
    );
    listenBrainz.getUserTopArtists.mockClear();

    const result = await client.getUserTopArtists("u", "overall");

    expect(listenBrainz.getUserTopArtists).not.toHaveBeenCalled();
    expect(!result.ok && result.error.type).toBe("CircuitOpenError");
  });
});

describe("createDiscoveryClient getUserTopTracks", () => {
  it("queries the configured user with the mapped range and maps listen counts", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserTopRecordings.mockResolvedValue(
      ok([
        { name: "Roads", artist: "Portishead", listenCount: 3 },
        { name: "Creep", artist: "Radiohead", mbid: MBID_B, listenCount: 9 },
      ]),
    );

    const result = await client.getUserTopTracks("someone-else", "3month", 5);

    expect(listenBrainz.getUserTopRecordings).toHaveBeenCalledWith(
      LB_USERNAME,
      "quarter",
      5,
    );
    expect(result.ok && result.value.map((t) => [t.name, t.playcount])).toEqual(
      [
        ["Creep", 9],
        ["Roads", 3],
      ],
    );
    expect(result.ok && result.value[0]?.url).toBe(
      `https://musicbrainz.org/recording/${MBID_B}`,
    );
  });

  it("returns ok([]) when no username is configured", async () => {
    const { client, listenBrainz } = createFakes({});

    expect(await client.getUserTopTracks("x", "overall")).toEqual(ok([]));
    expect(listenBrainz.getUserTopRecordings).not.toHaveBeenCalled();
  });

  it("returns an error result when ListenBrainz fails", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserTopRecordings.mockImplementation(
      failWith({ type: "ApiError", code: 500, message: "boom" }),
    );

    const result = await client.getUserTopTracks("x", "overall");

    expect(!result.ok && result.error.type).toBe("ApiError");
  });
});

describe("createDiscoveryClient getUserLovedTracks", () => {
  it("reads loved feedback for the configured user", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserLovedFeedback.mockResolvedValue(
      ok([
        {
          artist: "Massive Attack",
          track: "Teardrop",
          recordingMbid: MBID_C,
        },
      ]),
    );

    const result = await client.getUserLovedTracks("lastfm-user", 30);

    expect(listenBrainz.getUserLovedFeedback).toHaveBeenCalledWith(
      LB_USERNAME,
      30,
    );
    expect(result).toEqual(
      ok([
        {
          name: "Teardrop",
          artist: "Massive Attack",
          mbid: MBID_C,
          url: `https://musicbrainz.org/recording/${MBID_C}`,
        },
      ]),
    );
  });

  it("returns ok([]) when no username is configured", async () => {
    const { client, listenBrainz } = createFakes({ token: "t" });

    expect(await client.getUserLovedTracks("x")).toEqual(ok([]));
    expect(listenBrainz.getUserLovedFeedback).not.toHaveBeenCalled();
  });

  it("returns an error result when ListenBrainz fails", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserLovedFeedback.mockImplementation(
      failWith(networkError),
    );

    expect(await client.getUserLovedTracks("x")).toEqual({
      ok: false,
      error: networkError,
    });
  });
});

describe("createDiscoveryClient getUserRecentTracks", () => {
  it("reads listens for the configured user", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserListens.mockResolvedValue(
      ok([{ listenedAt: 1700000000, artist: "Portishead", track: "Roads" }]),
    );

    const result = await client.getUserRecentTracks("lastfm-user", 30);

    expect(listenBrainz.getUserListens).toHaveBeenCalledWith(LB_USERNAME, 30);
    expect(result).toEqual(
      ok([
        {
          name: "Roads",
          artist: "Portishead",
          url: "https://listenbrainz.org/search/?search_term=Portishead%20Roads&search_type=track",
        },
      ]),
    );
  });

  it("returns ok([]) when no username is configured", async () => {
    const { client, listenBrainz } = createFakes({});

    expect(await client.getUserRecentTracks("x")).toEqual(ok([]));
    expect(listenBrainz.getUserListens).not.toHaveBeenCalled();
  });

  it("returns an error result when ListenBrainz fails", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserListens.mockImplementation(failWith(networkError));

    expect((await client.getUserRecentTracks("x")).ok).toBe(false);
  });
});

describe("createDiscoveryClient getRecommendedTracks", () => {
  it("resolves CF recommendations via metadata, ordered by score and cut at the limit", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getCfRecommendations.mockResolvedValue(
      ok([
        { mbid: MBID_A, score: 0.2 },
        { mbid: MBID_B, score: 0.9 },
        { mbid: MBID_C, score: 0.5 },
        { mbid: MBID_D, score: 0.7 },
      ]),
    );
    listenBrainz.getRecordingMetadata.mockResolvedValue(
      ok(
        new Map([
          [MBID_A, { name: "Low", artist: "Cracker" }],
          [MBID_B, { name: "Teardrop", artist: "Massive Attack" }],
          [MBID_C, { name: "Roads", artist: "Portishead" }],
        ]),
      ),
    );

    const result = await client.getRecommendedTracks("sk", "secret", 2);

    expect(listenBrainz.getCfRecommendations).toHaveBeenCalledWith(
      LB_USERNAME,
      4,
    );
    expect(listenBrainz.getRecordingMetadata).toHaveBeenCalledWith([
      MBID_A,
      MBID_B,
      MBID_C,
      MBID_D,
    ]);
    expect(result).toEqual(
      ok([
        {
          name: "Teardrop",
          artist: "Massive Attack",
          url: `https://musicbrainz.org/recording/${MBID_B}`,
        },
        {
          name: "Roads",
          artist: "Portishead",
          url: `https://musicbrainz.org/recording/${MBID_C}`,
        },
      ]),
    );
  });

  it("returns ok([]) without a metadata call when CF recommendations are empty", async () => {
    const { client, listenBrainz } = createFakes();

    const result = await client.getRecommendedTracks("sk", "secret", 10);

    expect(result).toEqual(ok([]));
    expect(listenBrainz.getRecordingMetadata).not.toHaveBeenCalled();
  });

  it("returns ok([]) when no username is configured", async () => {
    const { client, listenBrainz } = createFakes({});

    expect(await client.getRecommendedTracks("sk", "secret")).toEqual(ok([]));
    expect(listenBrainz.getCfRecommendations).not.toHaveBeenCalled();
  });

  it("returns an error result when the CF call fails", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getCfRecommendations.mockImplementation(
      failWith(networkError),
    );

    expect(await client.getRecommendedTracks("sk", "secret")).toEqual({
      ok: false,
      error: networkError,
    });
  });

  it("returns an error result when the metadata call fails", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getCfRecommendations.mockResolvedValue(
      ok([{ mbid: MBID_A, score: 1 }]),
    );
    listenBrainz.getRecordingMetadata.mockImplementation(
      failWith(networkError),
    );

    expect((await client.getRecommendedTracks("sk", "secret")).ok).toBe(false);
  });
});

describe("createDiscoveryClient getUserNeighbours", () => {
  it("always returns ok([])", async () => {
    const { client } = createFakes();

    expect(await client.getUserNeighbours("lastfm-user", 5)).toEqual(ok([]));
  });
});
