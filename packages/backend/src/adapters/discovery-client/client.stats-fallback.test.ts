import { afterEach, describe, expect, it, vi } from "vitest";
import { ok } from "@signalform/shared";
import { createFakes } from "./test-fakes.js";
import type { LbListen } from "../listenbrainz-client/index.js";

const NOW = 1_800_000_000;
const listen = (
  artist: string,
  track: string,
  listenedAt: number,
): LbListen => ({
  artist,
  track,
  listenedAt,
});

afterEach(() => vi.useRealTimers());

describe("ListenBrainz stats fallbacks", () => {
  it("computes filtered artist and track counts from unsorted listens when stats are empty", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
    const fakes = createFakes({ username: "lb-user" });
    fakes.listenBrainz.getUserTopArtists.mockResolvedValue(ok([]));
    fakes.listenBrainz.getUserTopRecordings.mockResolvedValue(ok([]));
    fakes.listenBrainz.getUserListens.mockResolvedValue(
      ok([
        listen("Low", "Lullaby", NOW - 60),
        listen("Slowdive", "Alison", NOW - 30),
        listen("Low", "Words", NOW - 20),
        listen("Slowdive", "Alison", NOW - 10),
        listen("Slowdive", "When the Sun Hits", NOW - 5),
        listen("Old", "Track", NOW - 40 * 86_400),
      ]),
    );

    const artists = await fakes.client.getUserTopArtists("ignored", "7day", 2);
    const tracks = await fakes.client.getUserTopTracks("ignored", "7day", 2);

    expect(artists).toEqual(
      ok([
        {
          name: "Slowdive",
          playcount: 3,
          url: "https://listenbrainz.org/search/?search_term=Slowdive&search_type=artist",
        },
        {
          name: "Low",
          playcount: 2,
          url: "https://listenbrainz.org/search/?search_term=Low&search_type=artist",
        },
      ]),
    );
    expect(
      tracks.ok && tracks.value.map(({ name, playcount }) => [name, playcount]),
    ).toEqual([
      ["Alison", 2],
      ["Lullaby", 1],
    ]);
    expect(fakes.listenBrainz.getUserListens).toHaveBeenCalledTimes(1);
  });

  it("removes the seed and duplicate similar artists before collecting track recommendations", async () => {
    const fakes = createFakes({ username: "lb-user" });
    fakes.listenBrainz.getCfRecommendations.mockResolvedValue(ok([]));
    fakes.listenBrainz.getUserListens.mockResolvedValue(
      ok([
        listen("Seed Artist", "Seed Track", NOW),
        listen("Seed Artist", "Another Track", NOW - 10),
      ]),
    );
    fakes.musicBrainz.searchArtist.mockResolvedValue(
      ok([{ mbid: "artist-seed", name: "Seed Artist", score: 100 }]),
    );
    fakes.listenBrainz.getSimilarArtists.mockImplementation(async (mbid) =>
      mbid === "artist-seed"
        ? ok([
            { mbid: "artist-similar", name: "Similar Artist", score: 100 },
            { mbid: "artist-seed", name: "Seed Artist", score: 80 },
          ])
        : ok([{ mbid: "artist-similar", name: "Similar Artist", score: 100 }]),
    );
    fakes.listenBrainz.getTopRecordingsForArtist.mockResolvedValue(
      ok([
        {
          mbid: "track-low",
          name: "Low Track",
          artist: "Similar Artist",
          listenCount: 12,
          userCount: 3,
        },
        {
          mbid: "track-high",
          name: "High Track",
          artist: "Similar Artist",
          listenCount: 90,
          userCount: 10,
        },
        {
          mbid: "track-low",
          name: "Low Track",
          artist: "Similar Artist",
          listenCount: 12,
          userCount: 3,
        },
      ]),
    );

    const result = await fakes.client.getRecommendedTracks(1);

    expect(result).toEqual(
      ok([
        {
          name: "High Track",
          artist: "Similar Artist",
          url: "https://musicbrainz.org/recording/track-high",
        },
      ]),
    );
    expect(fakes.listenBrainz.getTopRecordingsForArtist).toHaveBeenCalledTimes(
      1,
    );
    expect(fakes.listenBrainz.getTopRecordingsForArtist).toHaveBeenCalledWith(
      "artist-similar",
    );
  });
});
