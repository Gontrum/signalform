import { describe, expect, it } from "vitest";
import { ok } from "@signalform/shared";
import type { DeezerPlaylist, DeezerTrack } from "../deezer-client/index.js";
import {
  createFakes,
  failWith,
  networkError,
  type Fakes,
} from "./test-fakes.js";

const MBID_A = "0f1e2d3c-0000-4000-8000-00000000000a";
const MBID_B = "0f1e2d3c-0000-4000-8000-00000000000b";
const MBID_C = "0f1e2d3c-0000-4000-8000-00000000000c";

const playlist = (
  id: number,
  title: string,
  nbTracks: number,
): DeezerPlaylist => ({
  id,
  title,
  nbTracks,
  link: `https://www.deezer.com/playlist/${id}`,
});

const track = (id: number, title: string, artistName: string): DeezerTrack => ({
  id,
  title,
  artistName,
  durationSec: 240,
  rank: 1000,
  link: `https://www.deezer.com/track/${id}`,
});

const withDeezerTagPlaylist = (fakes: Fakes): void => {
  fakes.deezer.searchPlaylists.mockResolvedValue(
    ok([
      playlist(11, "Trip Hop Essentials", 30),
      playlist(22, "Trip-Hop", 80),
      playlist(33, "trip hop", 5),
    ]),
  );
  fakes.deezer.getPlaylistTracks.mockResolvedValue(
    ok([
      track(1, "Teardrop", "Massive Attack"),
      track(2, "Roads", "Portishead"),
    ]),
  );
};

describe("createDiscoveryClient getTagTopTracks", () => {
  it("maps ListenBrainz tag radio with metadata, requesting twice the limit", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getTagRadioRecordings.mockResolvedValue(
      ok([MBID_C, MBID_A, MBID_B]),
    );
    listenBrainz.getRecordingMetadata.mockResolvedValue(
      ok(
        new Map([
          [MBID_A, { name: "Glory Box", artist: "Portishead" }],
          [MBID_C, { name: "Angel", artist: "Massive Attack" }],
        ]),
      ),
    );

    const result = await client.getTagTopTracks("trip hop", 1, 5);

    expect(listenBrainz.getTagRadioRecordings).toHaveBeenCalledWith(
      "trip hop",
      10,
    );
    expect(listenBrainz.getRecordingMetadata).toHaveBeenCalledWith([
      MBID_C,
      MBID_A,
      MBID_B,
    ]);
    expect(result).toEqual(
      ok([
        {
          name: "Angel",
          artist: "Massive Attack",
          mbid: MBID_C,
          url: `https://musicbrainz.org/recording/${MBID_C}`,
        },
        {
          name: "Glory Box",
          artist: "Portishead",
          mbid: MBID_A,
          url: `https://musicbrainz.org/recording/${MBID_A}`,
        },
      ]),
    );
    expect(deezer.searchPlaylists).not.toHaveBeenCalled();
  });

  it("uses the default limit of 50 (radio count 100) when omitted", async () => {
    const { client, listenBrainz } = createFakes();

    await client.getTagTopTracks("jazz");

    expect(listenBrainz.getTagRadioRecordings).toHaveBeenCalledWith(
      "jazz",
      100,
    );
  });

  it("falls back to the best Deezer playlist when ListenBrainz fails", async () => {
    const fakes = createFakes();
    withDeezerTagPlaylist(fakes);
    fakes.listenBrainz.getTagRadioRecordings.mockImplementation(
      failWith(networkError),
    );

    const result = await fakes.client.getTagTopTracks("trip hop", 1, 5);

    expect(fakes.deezer.searchPlaylists).toHaveBeenCalledWith("trip hop", 10);
    expect(fakes.deezer.getPlaylistTracks).toHaveBeenCalledWith(22, 5, 0);
    expect(result).toEqual(
      ok([
        {
          name: "Teardrop",
          artist: "Massive Attack",
          url: "https://www.deezer.com/track/1",
        },
        {
          name: "Roads",
          artist: "Portishead",
          url: "https://www.deezer.com/track/2",
        },
      ]),
    );
    expect(fakes.onSourceError).toHaveBeenCalledWith(
      "listenbrainz",
      "getTagTopTracks",
      networkError,
    );
  });

  it("falls back to Deezer on an empty radio without fetching metadata", async () => {
    const fakes = createFakes();
    withDeezerTagPlaylist(fakes);

    const result = await fakes.client.getTagTopTracks("trip hop", 1, 5);

    expect(fakes.listenBrainz.getRecordingMetadata).not.toHaveBeenCalled();
    expect(result.ok && result.value.map((t) => t.name)).toEqual([
      "Teardrop",
      "Roads",
    ]);
  });

  it("falls back to Deezer when no radio recording has metadata", async () => {
    const fakes = createFakes();
    withDeezerTagPlaylist(fakes);
    fakes.listenBrainz.getTagRadioRecordings.mockResolvedValue(
      ok([MBID_A, MBID_B]),
    );

    const result = await fakes.client.getTagTopTracks("trip hop", 1, 5);

    expect(fakes.listenBrainz.getRecordingMetadata).toHaveBeenCalledTimes(1);
    expect(fakes.deezer.getPlaylistTracks).toHaveBeenCalledTimes(1);
    expect(result.ok && result.value.map((t) => t.artist)).toEqual([
      "Massive Attack",
      "Portishead",
    ]);
  });

  it("pages the Deezer playlist with index (page - 1) * limit", async () => {
    const fakes = createFakes();
    withDeezerTagPlaylist(fakes);

    await fakes.client.getTagTopTracks("trip hop", 3, 7);

    expect(fakes.deezer.getPlaylistTracks).toHaveBeenCalledWith(22, 7, 14);
  });

  it("caches the tag playlist resolution across normalized spellings", async () => {
    const fakes = createFakes();
    withDeezerTagPlaylist(fakes);

    await fakes.client.getTagTopTracks("Trip Hop", 1, 5);
    await fakes.client.getTagTopTracks(" TRIP  hop", 2, 5);

    expect(fakes.deezer.searchPlaylists).toHaveBeenCalledTimes(1);
    expect(fakes.deezer.getPlaylistTracks).toHaveBeenNthCalledWith(2, 22, 5, 5);
  });

  it("caches that no suitable playlist exists", async () => {
    const { client, deezer } = createFakes();
    deezer.searchPlaylists.mockResolvedValue(
      ok([playlist(5, "Trip Hop", 3), playlist(6, "Chill Vibes", 90)]),
    );

    const first = await client.getTagTopTracks("trip hop", 1, 5);
    const second = await client.getTagTopTracks("trip hop", 1, 5);

    expect(deezer.searchPlaylists).toHaveBeenCalledTimes(1);
    expect(deezer.getPlaylistTracks).not.toHaveBeenCalled();
    expect(first).toEqual({ ok: true, value: [] });
    expect(second).toEqual({ ok: true, value: [] });
  });

  it("returns an empty list when both sources find nothing", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getTagRadioRecordings.mockResolvedValue(ok([]));
    deezer.searchPlaylists.mockResolvedValue(ok([]));

    const result = await client.getTagTopTracks("trip hop", 1, 5);

    expect(result).toEqual({ ok: true, value: [] });
    expect(deezer.getPlaylistTracks).not.toHaveBeenCalled();
  });

  it("does not cache a failed playlist search", async () => {
    const fakes = createFakes();
    withDeezerTagPlaylist(fakes);
    fakes.deezer.searchPlaylists.mockImplementationOnce(failWith(networkError));

    const first = await fakes.client.getTagTopTracks("trip hop", 1, 5);
    const second = await fakes.client.getTagTopTracks("trip hop", 1, 5);

    expect(first).toEqual({ ok: false, error: networkError });
    expect(fakes.deezer.searchPlaylists).toHaveBeenCalledTimes(2);
    expect(second.ok).toBe(true);
  });

  it("returns the fallback error when both sources fail", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getTagRadioRecordings.mockImplementation(
      failWith(networkError),
    );
    deezer.searchPlaylists.mockImplementation(
      failWith({ type: "TimeoutError", message: "timed out" }),
    );

    const result = await client.getTagTopTracks("trip hop", 1, 5);

    expect(result).toEqual({
      ok: false,
      error: { type: "TimeoutError", message: "timed out" },
    });
  });
});

describe("createDiscoveryClient getTagTopTracks breakers", () => {
  it("returns CircuitOpenError without calling anything once both breakers are open", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getTagRadioRecordings.mockImplementation(
      failWith(networkError),
    );
    deezer.searchPlaylists.mockImplementation(failWith(networkError));

    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getTagTopTracks("trip hop", 1, 5)),
      Promise.resolve<unknown>(undefined),
    );
    const result = await client.getTagTopTracks("trip hop", 1, 5);

    expect(listenBrainz.getTagRadioRecordings).toHaveBeenCalledTimes(5);
    expect(deezer.searchPlaylists).toHaveBeenCalledTimes(5);
    expect(!result.ok && result.error.type).toBe("CircuitOpenError");
  });

  it("returns an empty list when one breaker is open and the other source finds nothing", async () => {
    const { client, listenBrainz, deezer } = createFakes();
    listenBrainz.getTagRadioRecordings.mockImplementation(
      failWith(networkError),
    );
    deezer.searchPlaylists.mockResolvedValue(ok([]));

    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getTagTopTracks("trip hop", 1, 5)),
      Promise.resolve<unknown>(undefined),
    );
    const result = await client.getTagTopTracks("dub", 1, 5);

    expect(result).toEqual({ ok: true, value: [] });
    expect(listenBrainz.getTagRadioRecordings).toHaveBeenCalledTimes(5);
    expect(deezer.searchPlaylists).toHaveBeenLastCalledWith("dub", 10);
  });
});
