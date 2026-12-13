import { describe, expect, it } from "vitest";
import { ok, err } from "@signalform/shared";
import {
  RADIOHEAD_MBID,
  createFakes,
  failWith,
  networkError,
} from "./test-fakes.js";

const RADIOHEAD_QID = "Q44190";
const OK_COMPUTER_MBID = "b1392450-e666-3926-a536-22c65f834433";
const OK_COMPUTER_QID = "Q213574";

const unsortedGenres = [
  { name: "electronic", count: 3 },
  { name: "alternative rock", count: 12 },
  { name: "art rock", count: 7 },
];

const notFound = {
  type: "NotFoundError",
  code: 6,
  message: "No discovery results found",
} as const;

const enExtract = {
  title: "Radiohead",
  extract: "Radiohead are an English rock band.",
  url: "https://en.wikipedia.org/wiki/Radiohead",
};

describe("createDiscoveryClient getArtistInfo", () => {
  it("builds artist info from MusicBrainz details and the Wikipedia intro", async () => {
    const { client, musicBrainz, wikimedia } = createFakes();
    musicBrainz.getArtistDetails.mockResolvedValue(
      ok({
        mbid: RADIOHEAD_MBID,
        name: "Radiohead",
        wikidataId: RADIOHEAD_QID,
        genres: unsortedGenres,
      }),
    );
    wikimedia.getSitelinks.mockResolvedValue(
      ok({ en: "Radiohead", de: "Radiohead (Band)" }),
    );
    wikimedia.getIntroExtract.mockResolvedValue(ok(enExtract));

    const result = await client.getArtistInfo("Radiohead");

    expect(result).toEqual(
      ok({
        name: "Radiohead",
        mbid: RADIOHEAD_MBID,
        listeners: 0,
        playcount: 0,
        tags: ["alternative rock", "art rock", "electronic"],
        bio: "Radiohead are an English rock band.",
      }),
    );
    expect(musicBrainz.getArtistDetails).toHaveBeenCalledWith(RADIOHEAD_MBID);
    expect(wikimedia.getSitelinks).toHaveBeenCalledWith(RADIOHEAD_QID, [
      "en",
      "en",
    ]);
    expect(wikimedia.getIntroExtract).toHaveBeenCalledWith("en", "Radiohead");
  });

  it("falls back to the English article when the requested language has no sitelink", async () => {
    const { client, musicBrainz, wikimedia } = createFakes();
    musicBrainz.getArtistDetails.mockResolvedValue(
      ok({
        mbid: RADIOHEAD_MBID,
        name: "Radiohead",
        wikidataId: RADIOHEAD_QID,
        genres: [],
      }),
    );
    wikimedia.getSitelinks.mockResolvedValue(ok({ en: "Radiohead" }));
    wikimedia.getIntroExtract.mockResolvedValue(ok(enExtract));

    const result = await client.getArtistInfo("Radiohead", "de");

    expect(wikimedia.getSitelinks).toHaveBeenCalledWith(RADIOHEAD_QID, [
      "de",
      "en",
    ]);
    expect(wikimedia.getIntroExtract).toHaveBeenCalledWith("en", "Radiohead");
    expect(result.ok && result.value.bio).toBe(
      "Radiohead are an English rock band.",
    );
  });

  it("returns tags with an empty bio and skips Wikimedia without a Wikidata id", async () => {
    const { client, musicBrainz, wikimedia } = createFakes();
    musicBrainz.getArtistDetails.mockResolvedValue(
      ok({ mbid: RADIOHEAD_MBID, name: "Radiohead", genres: unsortedGenres }),
    );

    const result = await client.getArtistInfo("Radiohead");

    expect(result).toEqual(
      ok({
        name: "Radiohead",
        mbid: RADIOHEAD_MBID,
        listeners: 0,
        playcount: 0,
        tags: ["alternative rock", "art rock", "electronic"],
        bio: "",
      }),
    );
    expect(wikimedia.getSitelinks).not.toHaveBeenCalled();
    expect(wikimedia.getIntroExtract).not.toHaveBeenCalled();
  });

  it.each([
    ["a network error", networkError],
    ["a missing article", { type: "NotFoundError", message: "gone" } as const],
  ])(
    "degrades to an empty bio when the extract fails with %s",
    async (_label, error) => {
      const { client, musicBrainz, wikimedia } = createFakes();
      musicBrainz.getArtistDetails.mockResolvedValue(
        ok({
          mbid: RADIOHEAD_MBID,
          name: "Radiohead",
          wikidataId: RADIOHEAD_QID,
          genres: unsortedGenres,
        }),
      );
      wikimedia.getSitelinks.mockResolvedValue(ok({ en: "Radiohead" }));
      wikimedia.getIntroExtract.mockImplementation(failWith(error));

      const result = await client.getArtistInfo("Radiohead");

      expect(result.ok).toBe(true);
      expect(result.ok && result.value.bio).toBe("");
      expect(result.ok && result.value.tags).toEqual([
        "alternative rock",
        "art rock",
        "electronic",
      ]);
    },
  );

  it("degrades to an empty bio when the sitelink lookup fails", async () => {
    const { client, musicBrainz, wikimedia } = createFakes();
    musicBrainz.getArtistDetails.mockResolvedValue(
      ok({
        mbid: RADIOHEAD_MBID,
        name: "Radiohead",
        wikidataId: RADIOHEAD_QID,
        genres: [],
      }),
    );
    wikimedia.getSitelinks.mockImplementation(failWith(networkError));

    const result = await client.getArtistInfo("Radiohead");

    expect(result.ok && result.value.bio).toBe("");
    expect(wikimedia.getIntroExtract).not.toHaveBeenCalled();
  });

  it("returns NotFoundError when MusicBrainz finds no matching artist", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.searchArtist.mockResolvedValue(ok([]));

    const result = await client.getArtistInfo("Radiohead");

    expect(result).toEqual(err(notFound));
    expect(musicBrainz.getArtistDetails).not.toHaveBeenCalled();
  });

  it("returns NotFoundError when the artist details lookup is a 404", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.getArtistDetails.mockImplementation(
      failWith({ type: "NotFoundError", message: "gone" }),
    );

    const result = await client.getArtistInfo("Radiohead");

    expect(result).toEqual(err(notFound));
  });

  it("returns the MusicBrainz error and reports it when MusicBrainz is down", async () => {
    const { client, musicBrainz, onSourceError } = createFakes();
    const serverError = {
      type: "ApiError",
      code: 503,
      message: "down",
    } as const;
    musicBrainz.searchArtist.mockImplementation(failWith(serverError));

    const result = await client.getArtistInfo("Radiohead");

    expect(result).toEqual(err(serverError));
    expect(onSourceError).toHaveBeenCalledWith(
      "musicbrainz",
      "getArtistInfo",
      serverError,
    );
  });

  it("opens the Wikimedia breaker after repeated transient failures and still returns info", async () => {
    const fakes = createFakes();
    const { client } = fakes;
    fakes.musicBrainz.getArtistDetails.mockResolvedValue(
      ok({
        mbid: RADIOHEAD_MBID,
        name: "Radiohead",
        wikidataId: RADIOHEAD_QID,
        genres: unsortedGenres,
      }),
    );
    fakes.wikimedia.getSitelinks.mockImplementation(failWith(networkError));

    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getArtistInfo("Radiohead")),
      Promise.resolve<unknown>(undefined),
    );
    const result = await client.getArtistInfo("Radiohead");

    expect(fakes.wikimedia.getSitelinks).toHaveBeenCalledTimes(5);
    expect(result).toEqual(
      ok({
        name: "Radiohead",
        mbid: RADIOHEAD_MBID,
        listeners: 0,
        playcount: 0,
        tags: ["alternative rock", "art rock", "electronic"],
        bio: "",
      }),
    );
  });
});

describe("createDiscoveryClient getAlbumInfo", () => {
  it("picks the matching release group and builds album info with wiki text", async () => {
    const { client, musicBrainz, wikimedia } = createFakes();
    musicBrainz.searchReleaseGroup.mockResolvedValue(
      ok([
        {
          mbid: "tribute-mbid",
          title: "OK Computer",
          artist: "Various Artists",
          score: 100,
        },
        {
          mbid: "oknotok-mbid",
          title: "OK Computer OKNOTOK 1997 2017",
          artist: "Radiohead",
          score: 95,
        },
        {
          mbid: OK_COMPUTER_MBID,
          title: "OK Computer",
          artist: "Radiohead",
          score: 92,
        },
      ]),
    );
    musicBrainz.getReleaseGroupDetails.mockResolvedValue(
      ok({
        mbid: OK_COMPUTER_MBID,
        name: "OK Computer",
        wikidataId: OK_COMPUTER_QID,
        genres: unsortedGenres,
      }),
    );
    wikimedia.getSitelinks.mockResolvedValue(
      ok({ en: "OK Computer", de: "OK Computer" }),
    );
    wikimedia.getIntroExtract.mockResolvedValue(
      ok({
        title: "OK Computer",
        extract: "OK Computer ist das dritte Studioalbum.",
        url: "https://de.wikipedia.org/wiki/OK_Computer",
      }),
    );

    const result = await client.getAlbumInfo("Radiohead", "OK Computer", "de");

    expect(musicBrainz.searchReleaseGroup).toHaveBeenCalledWith(
      "Radiohead",
      "OK Computer",
    );
    expect(musicBrainz.getReleaseGroupDetails).toHaveBeenCalledWith(
      OK_COMPUTER_MBID,
    );
    expect(wikimedia.getSitelinks).toHaveBeenCalledWith(OK_COMPUTER_QID, [
      "de",
      "en",
    ]);
    expect(wikimedia.getIntroExtract).toHaveBeenCalledWith("de", "OK Computer");
    expect(result).toEqual(
      ok({
        name: "OK Computer",
        mbid: OK_COMPUTER_MBID,
        listeners: 0,
        playcount: 0,
        tags: ["alternative rock", "art rock", "electronic"],
        wiki: "OK Computer ist das dritte Studioalbum.",
      }),
    );
  });

  it("returns NotFoundError when no release group matches", async () => {
    const { client, musicBrainz } = createFakes();
    musicBrainz.searchReleaseGroup.mockResolvedValue(
      ok([
        {
          mbid: "other",
          title: "Kid A",
          artist: "Radiohead",
          score: 40,
        },
      ]),
    );

    const result = await client.getAlbumInfo("Radiohead", "OK Computer");

    expect(result).toEqual(err(notFound));
    expect(musicBrainz.getReleaseGroupDetails).not.toHaveBeenCalled();
  });

  it("returns the MusicBrainz error and reports it when the search fails", async () => {
    const { client, musicBrainz, onSourceError } = createFakes();
    musicBrainz.searchReleaseGroup.mockImplementation(failWith(networkError));

    const result = await client.getAlbumInfo("Radiohead", "OK Computer");

    expect(result).toEqual(err(networkError));
    expect(onSourceError).toHaveBeenCalledWith(
      "musicbrainz",
      "getAlbumInfo",
      networkError,
    );
  });
});
