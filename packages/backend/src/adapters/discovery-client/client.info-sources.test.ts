import { describe, expect, it } from "vitest";
import { ok, err, type Result } from "@signalform/shared";
import type { DiscogsError } from "../discogs-client/index.js";
import {
  RADIOHEAD_MBID,
  createFakes,
  createNotConfiguredDiscogs,
} from "./test-fakes.js";

const notFound = {
  type: "NotFoundError",
  code: 6,
  message: "No discovery results found",
} as const;

const discogsNetworkError: DiscogsError = {
  type: "NetworkError",
  message: "discogs unreachable",
};

const failDiscogs = (): Promise<Result<never, DiscogsError>> =>
  Promise.resolve(err(discogsNetworkError));

const OK_COMPUTER_MBID = "b1392450-e666-3926-a536-22c65f834433";

describe("createDiscoveryClient info with Discogs not configured", () => {
  it("returns NotFoundError for an unknown artist", async () => {
    const discogs = createNotConfiguredDiscogs();
    const { client, musicBrainz } = createFakes(undefined, { discogs });
    musicBrainz.searchArtist.mockResolvedValue(ok([]));

    const result = await client.getArtistInfo("Nobody Knows");

    expect(result).toEqual(err(notFound));
    expect(discogs.searchArtists).toHaveBeenCalledWith("Nobody Knows");
  });

  it("returns NotFoundError for an unknown album", async () => {
    const discogs = createNotConfiguredDiscogs();
    const { client, musicBrainz } = createFakes(undefined, { discogs });
    musicBrainz.searchReleaseGroup.mockResolvedValue(ok([]));

    const result = await client.getAlbumInfo("Radiohead", "Unreleased Demo");

    expect(result).toEqual(err(notFound));
    expect(discogs.searchMasters).toHaveBeenCalledWith(
      "Radiohead",
      "Unreleased Demo",
    );
  });
});

describe("createDiscoveryClient info with a failing Discogs", () => {
  it("returns the Discogs transient error when no other source has the artist", async () => {
    const { client, musicBrainz, discogs } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(ok([]));
    discogs.searchArtists.mockImplementation(failDiscogs);

    const result = await client.getArtistInfo("Nobody Knows");

    expect(result).toEqual(err(discogsNetworkError));
  });

  it("returns the Discogs transient error when no other source has the album", async () => {
    const { client, musicBrainz, discogs } = createFakes();
    musicBrainz.searchReleaseGroup.mockResolvedValue(ok([]));
    discogs.searchMasters.mockImplementation(failDiscogs);

    const result = await client.getAlbumInfo("Radiohead", "Unreleased Demo");

    expect(result).toEqual(err(discogsNetworkError));
  });

  it("keeps MusicBrainz artist data when the Discogs bio lookup fails", async () => {
    const { client, musicBrainz, discogs } = createFakes();
    musicBrainz.getArtistDetails.mockResolvedValue(
      ok({
        mbid: RADIOHEAD_MBID,
        name: "Radiohead",
        genres: [{ name: "art rock", count: 4 }],
      }),
    );
    discogs.searchArtists.mockImplementation(failDiscogs);

    const result = await client.getArtistInfo("Radiohead");

    expect(result).toEqual(
      ok({
        name: "Radiohead",
        mbid: RADIOHEAD_MBID,
        listeners: 0,
        playcount: 0,
        tags: ["art rock"],
        bio: "",
      }),
    );
    expect(discogs.searchArtists).toHaveBeenCalledWith("Radiohead");
  });

  it("keeps MusicBrainz album data when the Discogs master lookup fails", async () => {
    const { client, musicBrainz, discogs } = createFakes();
    musicBrainz.searchReleaseGroup.mockResolvedValue(
      ok([
        {
          mbid: OK_COMPUTER_MBID,
          title: "OK Computer",
          artist: "Radiohead",
          score: 100,
        },
      ]),
    );
    musicBrainz.getReleaseGroupDetails.mockResolvedValue(
      ok({
        mbid: OK_COMPUTER_MBID,
        name: "OK Computer",
        genres: [{ name: "alternative rock", count: 9 }],
      }),
    );
    discogs.searchMasters.mockImplementation(failDiscogs);

    const result = await client.getAlbumInfo("Radiohead", "OK Computer");

    expect(result.ok && result.value.name).toBe("OK Computer");
    expect(result.ok && result.value.mbid).toBe(OK_COMPUTER_MBID);
    expect(result.ok && result.value.tags).toEqual(["alternative rock"]);
    expect(discogs.searchMasters).toHaveBeenCalledTimes(1);
  });

  it("opens only the Discogs breaker and keeps MusicBrainz working", async () => {
    const { client, musicBrainz, discogs } = createFakes();
    musicBrainz.searchArtist.mockImplementation(async (name) =>
      name === "Radiohead"
        ? ok([{ mbid: RADIOHEAD_MBID, name: "Radiohead", score: 100 }])
        : ok([]),
    );
    discogs.searchArtists.mockImplementation(failDiscogs);

    await [1, 2, 3, 4, 5, 6].reduce<Promise<void>>(async (previous, index) => {
      await previous;
      await client.getArtistInfo(`Unknown ${index}`);
    }, Promise.resolve());
    expect(discogs.searchArtists).toHaveBeenCalledTimes(5);

    const result = await client.getArtistInfo("Radiohead");

    expect(result.ok && result.value.mbid).toBe(RADIOHEAD_MBID);
    expect(musicBrainz.getArtistDetails).toHaveBeenCalledWith(RADIOHEAD_MBID);
    expect(discogs.searchArtists).toHaveBeenCalledTimes(5);
  });
});

describe("createDiscoveryClient info source selection", () => {
  it("skips MusicBrainz details when ListenBrainz metadata is complete", async () => {
    const { client, musicBrainz, listenBrainz } = createFakes();
    listenBrainz.getArtistMetadata.mockResolvedValue(
      ok({ name: "Radiohead", wikidataId: "Q44190", tags: ["art rock"] }),
    );

    const result = await client.getArtistInfo("Radiohead");

    expect(result.ok && result.value.tags).toEqual(["art rock"]);
    expect(musicBrainz.getArtistDetails).not.toHaveBeenCalled();
  });

  it("caches a Discogs artist without an exact match", async () => {
    const { client, musicBrainz, discogs } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(ok([]));
    discogs.searchArtists.mockResolvedValue(
      ok([{ id: 7, name: "Nobody Knows Band" }]),
    );

    const first = await client.getArtistInfo("Nobody Knows");
    const second = await client.getArtistInfo("Nobody Knows");

    expect(first).toEqual(err(notFound));
    expect(second).toEqual(err(notFound));
    expect(discogs.searchArtists).toHaveBeenCalledTimes(1);
    expect(discogs.getArtistProfile).not.toHaveBeenCalled();
  });

  it("caches a Discogs master without an exact match", async () => {
    const { client, musicBrainz, discogs } = createFakes();
    musicBrainz.searchReleaseGroup.mockResolvedValue(ok([]));
    discogs.searchMasters.mockResolvedValue(
      ok([{ id: 9, title: "Demo Tape" }]),
    );

    const first = await client.getAlbumInfo("Radiohead", "Unreleased Demo");
    const second = await client.getAlbumInfo("Radiohead", "Unreleased Demo");

    expect(first).toEqual(err(notFound));
    expect(second).toEqual(err(notFound));
    expect(discogs.searchMasters).toHaveBeenCalledTimes(1);
    expect(discogs.getMaster).not.toHaveBeenCalled();
  });
});
