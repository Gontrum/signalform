import { err, ok } from "@signalform/shared";
import { describe, expect, it } from "vitest";
import type { HttpSourceError } from "../../http-source.js";
import type { MusicBrainzEntityDetails } from "../../musicbrainz-client/index.js";
import {
  albumLookupName,
  artistInfoFromDiscogs,
  artistInfoFromIdentity,
  discogsArtistBio,
  discogsMiss,
  mergeAlbumInfoSources,
  mergeArtistInfoSources,
  needsDiscogsAlbumInfo,
  needsDiscogsText,
  needsMbDetails,
  toDiscogsAlbumInfo,
} from "./info-merge.js";
import { NONE, NOT_FOUND_CODE, type Miss } from "./results.js";

const OPEN: Miss = { kind: "open" };
const errorMiss = (error: HttpSourceError): Miss => ({ kind: "error", error });
const NOT_CONFIGURED = errorMiss({
  type: "NotConfigured",
  message: "no token",
});
const TIMEOUT = errorMiss({ type: "TimeoutError", message: "discogs slow" });
const RATE_LIMITED = errorMiss({ type: "ApiError", code: 429, message: "429" });
const SERVER_DOWN = errorMiss({ type: "ApiError", code: 502, message: "502" });
const FORBIDDEN = errorMiss({ type: "ApiError", code: 403, message: "403" });
const PARSE = errorMiss({ type: "ParseError", message: "bad json" });
const MB_DOWN = errorMiss({ type: "NetworkError", message: "mb offline" });

const NOT_FOUND = {
  type: "NotFoundError",
  code: NOT_FOUND_CODE,
  message: "No discovery results found",
};

const mbDetails = (
  overrides: Partial<MusicBrainzEntityDetails> = {},
): MusicBrainzEntityDetails => ({
  mbid: "mb-1",
  name: "MB Name",
  wikidataId: "Q-mb",
  discogsId: 42,
  genres: [
    { name: "shoegaze", count: 2 },
    { name: "dream pop", count: 9 },
  ],
  ...overrides,
});

describe("needsMbDetails", () => {
  it("needs MusicBrainz when LB metadata is missing, lacks a wikidata id, or has no tags", () => {
    expect(needsMbDetails(undefined)).toBe(true);
    expect(needsMbDetails({ name: "A", tags: ["rock"] })).toBe(true);
    expect(needsMbDetails({ name: "A", wikidataId: "Q1", tags: [] })).toBe(
      true,
    );
  });

  it("skips MusicBrainz when LB metadata is complete", () => {
    expect(
      needsMbDetails({ name: "A", wikidataId: "Q1", tags: ["rock"] }),
    ).toBe(false);
  });
});

describe("needsDiscogsText / needsDiscogsAlbumInfo", () => {
  it("needs Discogs text only when Wikipedia produced none", () => {
    expect(needsDiscogsText(undefined)).toBe(true);
    expect(needsDiscogsText("wiki")).toBe(false);
  });

  it("needs Discogs album info without wiki text or without MB genres", () => {
    expect(needsDiscogsAlbumInfo(undefined, mbDetails())).toBe(true);
    expect(needsDiscogsAlbumInfo("wiki", mbDetails({ genres: [] }))).toBe(true);
    expect(needsDiscogsAlbumInfo("wiki", undefined)).toBe(true);
    expect(needsDiscogsAlbumInfo("wiki", mbDetails())).toBe(false);
  });
});

describe("albumLookupName", () => {
  it("prefers the MusicBrainz title over the requested one", () => {
    expect(albumLookupName("loveless (remaster)", mbDetails())).toBe("MB Name");
    expect(albumLookupName("loveless", undefined)).toBe("loveless");
  });
});

describe("discogsMiss", () => {
  it.each([NOT_CONFIGURED, NONE, FORBIDDEN, PARSE])(
    "treats %o as a plain miss",
    (miss) => {
      expect(discogsMiss(miss)).toEqual(NONE);
    },
  );

  it.each([TIMEOUT, RATE_LIMITED, SERVER_DOWN, OPEN])(
    "keeps transient %o",
    (miss) => {
      expect(discogsMiss(miss)).toBe(miss);
    },
  );
});

describe("discogsArtistBio", () => {
  it("returns the cleaned profile", () => {
    expect(
      discogsArtistBio({ name: "X", profile: "Member of [a=Slowdive (2)]." }),
    ).toBe("Member of Slowdive.");
  });

  it("returns undefined for a missing or markup-only profile", () => {
    expect(discogsArtistBio({ name: "X" })).toBeUndefined();
    expect(
      discogsArtistBio({ name: "X", profile: " [r=123] " }),
    ).toBeUndefined();
  });
});

describe("toDiscogsAlbumInfo", () => {
  it("combines genres then styles and cleans the notes", () => {
    expect(
      toDiscogsAlbumInfo(
        ok({
          title: "Loveless",
          notes: "[b]Recorded[/b] 1989–1991",
          genres: ["Rock"],
          styles: ["Shoegaze", "Noise"],
        }),
      ),
    ).toEqual({
      notes: "Recorded 1989–1991",
      tags: ["Rock", "Shoegaze", "Noise"],
    });
  });

  it("drops empty notes", () => {
    expect(
      toDiscogsAlbumInfo(
        ok({ title: "T", notes: "[m=1]", genres: [], styles: [] }),
      ),
    ).toEqual({ tags: [] });
  });

  it("carries the miss of a failed lookup", () => {
    expect(toDiscogsAlbumInfo(err(TIMEOUT))).toEqual({
      tags: [],
      error: TIMEOUT,
    });
  });
});

describe("mergeArtistInfoSources", () => {
  it("prefers LB name, wikidata id and tags over MusicBrainz", () => {
    expect(
      mergeArtistInfoSources({
        artist: "requested",
        mbid: ok("mbid-1"),
        lbMetadata: {
          name: "LB Name",
          wikidataId: "Q-lb",
          tags: ["noise pop"],
        },
        mbDetails: ok(mbDetails()),
      }),
    ).toEqual(
      ok({
        name: "LB Name",
        mbid: "mbid-1",
        wikidataId: "Q-lb",
        discogsId: 42,
        genres: [{ name: "noise pop", count: 0 }],
      }),
    );
  });

  it("falls back to MusicBrainz genres and wikidata id when LB has neither", () => {
    const merged = mergeArtistInfoSources({
      artist: "requested",
      mbid: ok("mbid-1"),
      lbMetadata: { name: "LB Name", tags: [] },
      mbDetails: ok(mbDetails()),
    });

    expect(merged).toEqual(
      ok({
        name: "LB Name",
        mbid: "mbid-1",
        wikidataId: "Q-mb",
        discogsId: 42,
        genres: mbDetails().genres,
      }),
    );
  });

  it("uses MusicBrainz name and genres when LB failed", () => {
    const fromMb = mergeArtistInfoSources({
      artist: "requested",
      mbid: ok("mbid-1"),
      mbDetails: ok(mbDetails({ wikidataId: undefined, discogsId: undefined })),
    });

    expect(fromMb).toEqual(
      ok({ name: "MB Name", mbid: "mbid-1", genres: mbDetails().genres }),
    );
  });

  it("returns the MBID resolution miss when the artist is unknown to MusicBrainz", () => {
    expect(mergeArtistInfoSources({ artist: "x", mbid: err(MB_DOWN) })).toEqual(
      err(MB_DOWN),
    );
  });

  it("returns the MB details miss when neither LB nor MB produced data", () => {
    expect(
      mergeArtistInfoSources({
        artist: "x",
        mbid: ok("mbid-1"),
        mbDetails: err(OPEN),
      }),
    ).toEqual(err(OPEN));
    expect(mergeArtistInfoSources({ artist: "x", mbid: ok("mbid-1") })).toEqual(
      err(NONE),
    );
  });
});

describe("artistInfoFromIdentity", () => {
  const identity = {
    name: "Slowdive",
    mbid: "mbid-1",
    genres: [
      { name: "shoegaze", count: 1 },
      { name: "dream pop", count: 5 },
    ],
  };

  it("prefers wiki text over the Discogs bio", () => {
    expect(artistInfoFromIdentity(identity, "wiki", "discogs")).toEqual({
      name: "Slowdive",
      mbid: "mbid-1",
      listeners: 0,
      playcount: 0,
      tags: ["dream pop", "shoegaze"],
      bio: "wiki",
    });
  });

  it("uses the Discogs bio without wiki text, and empty without either", () => {
    expect(artistInfoFromIdentity(identity, undefined, "discogs").bio).toBe(
      "discogs",
    );
    expect(artistInfoFromIdentity(identity, undefined, undefined).bio).toBe("");
  });
});

describe("artistInfoFromDiscogs", () => {
  it("builds info from a Discogs profile with a non-empty bio", () => {
    expect(
      artistInfoFromDiscogs(NONE, ok({ name: "Obscure", profile: "Bio." })),
    ).toEqual(
      ok({
        name: "Obscure",
        listeners: 0,
        playcount: 0,
        tags: [],
        bio: "Bio.",
      }),
    );
  });

  it.each([
    ["not configured", err(NOT_CONFIGURED)],
    ["no exact match", err(NONE)],
    ["empty profile", ok({ name: "Obscure" })],
    ["non-transient client error", err(FORBIDDEN)],
  ] as const)("reports a plain 404 when Discogs has %s", (_label, profile) => {
    expect(artistInfoFromDiscogs(NONE, profile)).toEqual(err(NOT_FOUND));
  });

  it("surfaces a transient Discogs failure when nothing else produced data", () => {
    expect(artistInfoFromDiscogs(NONE, err(TIMEOUT))).toEqual(
      err({ type: "TimeoutError", message: "discogs slow" }),
    );
    expect(artistInfoFromDiscogs(NONE, err(RATE_LIMITED))).toEqual(
      err({ type: "ApiError", code: 429, message: "429" }),
    );
  });

  it("keeps the MusicBrainz miss when Discogs is a plain miss", () => {
    expect(artistInfoFromDiscogs(MB_DOWN, err(NOT_CONFIGURED))).toEqual(
      err({ type: "NetworkError", message: "mb offline" }),
    );
    expect(artistInfoFromDiscogs(OPEN, err(NONE))).toEqual(
      err({
        type: "CircuitOpenError",
        message: "All discovery sources are unavailable (circuits open)",
      }),
    );
  });

  it("reports circuit open only when both sources are open", () => {
    expect(artistInfoFromDiscogs(OPEN, err(OPEN))).toEqual(
      err(expect.objectContaining({ type: "CircuitOpenError" })),
    );
    expect(artistInfoFromDiscogs(NONE, err(OPEN))).toEqual(err(NOT_FOUND));
  });
});

describe("mergeAlbumInfoSources", () => {
  const group = ok({
    mbid: "rg-1",
    title: "Loveless",
    artist: "My Bloody Valentine",
    score: 100,
  });

  it("uses MB name, mbid, genres and wiki text over Discogs", () => {
    expect(
      mergeAlbumInfoSources({
        album: "loveless",
        releaseGroup: group,
        mbDetails: ok(mbDetails()),
        extract: "wiki",
        discogs: { notes: "discogs notes", tags: ["Rock"] },
      }),
    ).toEqual(
      ok({
        name: "MB Name",
        mbid: "mb-1",
        listeners: 0,
        playcount: 0,
        tags: ["dream pop", "shoegaze"],
        wiki: "wiki",
      }),
    );
  });

  it("fills genres and text from Discogs when MB has no genres and no wiki text", () => {
    expect(
      mergeAlbumInfoSources({
        album: "loveless",
        releaseGroup: group,
        mbDetails: ok(mbDetails({ genres: [] })),
        discogs: { notes: "discogs notes", tags: ["Rock", "Shoegaze"] },
      }),
    ).toEqual(
      ok({
        name: "MB Name",
        mbid: "mb-1",
        listeners: 0,
        playcount: 0,
        tags: ["Rock", "Shoegaze"],
        wiki: "discogs notes",
      }),
    );
  });

  it("builds info from Discogs alone with the requested album name", () => {
    expect(
      mergeAlbumInfoSources({
        album: "loveless",
        releaseGroup: err(NONE),
        discogs: { tags: ["Rock"] },
      }),
    ).toEqual(
      ok({
        name: "loveless",
        listeners: 0,
        playcount: 0,
        tags: ["Rock"],
        wiki: "",
      }),
    );
  });

  it("ignores a Discogs failure when MusicBrainz produced data", () => {
    expect(
      mergeAlbumInfoSources({
        album: "loveless",
        releaseGroup: group,
        mbDetails: ok(mbDetails()),
        discogs: { tags: [], error: TIMEOUT },
      }),
    ).toEqual(ok(expect.objectContaining({ name: "MB Name", wiki: "" })));
  });

  it.each([
    ["not configured", NOT_CONFIGURED],
    ["no exact match", NONE],
    ["non-transient client error", FORBIDDEN],
    ["no lookup at all", undefined],
  ] as const)("reports a plain 404 when Discogs has %s", (_label, error) => {
    expect(
      mergeAlbumInfoSources({
        album: "unknown",
        releaseGroup: err(NONE),
        discogs: { tags: [], ...(error ? { error } : {}) },
      }),
    ).toEqual(err(NOT_FOUND));
  });

  it("surfaces a transient Discogs failure when nothing else produced data", () => {
    expect(
      mergeAlbumInfoSources({
        album: "unknown",
        releaseGroup: err(NONE),
        discogs: { tags: [], error: SERVER_DOWN },
      }),
    ).toEqual(err({ type: "ApiError", code: 502, message: "502" }));
  });

  it("keeps the MB details miss when the release group resolved", () => {
    expect(
      mergeAlbumInfoSources({
        album: "loveless",
        releaseGroup: group,
        mbDetails: err(MB_DOWN),
        discogs: { tags: [], error: NOT_CONFIGURED },
      }),
    ).toEqual(err({ type: "NetworkError", message: "mb offline" }));
  });

  it("keeps the release-group miss when it failed to resolve", () => {
    expect(
      mergeAlbumInfoSources({
        album: "loveless",
        releaseGroup: err(OPEN),
        discogs: { tags: [], error: NONE },
      }),
    ).toEqual(err(expect.objectContaining({ type: "CircuitOpenError" })));
  });
});
