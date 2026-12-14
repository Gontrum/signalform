import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createMusicBrainzClient } from "./client.js";

const fetchMock = vi.fn();

const textResponse = (
  text: string,
  status = 200,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status,
  text: async () => text,
});

const jsonResponse = (
  body: unknown,
  status = 200,
): ReturnType<typeof textResponse> =>
  textResponse(JSON.stringify(body), status);

const requestUrl = (): URL => new URL(String(fetchMock.mock.calls[0]?.[0]));

const makeClient = (): ReturnType<typeof createMusicBrainzClient> =>
  createMusicBrainzClient({ timeout: 5000 });

const USER_AGENT = "Signalform ( https://github.com/Gontrum/signalform )";
const RADIOHEAD_MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";
const OK_COMPUTER_MBID = "b1392450-e666-3926-a536-22c65f834433";

const radioheadBody = (
  overrides: Readonly<Record<string, unknown>> = {},
): Readonly<Record<string, unknown>> => ({
  id: RADIOHEAD_MBID,
  name: "Radiohead",
  type: "Group",
  relations: [
    {
      type: "discogs",
      url: { resource: "https://www.discogs.com/artist/3840" },
    },
    {
      type: "wikidata",
      url: { resource: "https://www.wikidata.org/wiki/Q44190" },
    },
  ],
  genres: [
    { name: "rock", count: 9, id: "0e3fc579-2d24-4f20-9dae-736e1ec78798" },
    { name: "alternative rock", count: 24 },
    { name: "art rock", count: 15 },
  ],
  ...overrides,
});

const okComputerBody = {
  id: OK_COMPUTER_MBID,
  title: "OK Computer",
  "primary-type": "Album",
  relations: [
    {
      type: "allmusic",
      url: { resource: "https://www.allmusic.com/album/mw0000024289" },
    },
    {
      type: "discogs",
      url: { resource: "https://www.discogs.com/master/21491" },
    },
    {
      type: "lyrics",
      url: { resource: "https://genius.com/albums/Radiohead/Ok-computer" },
    },
    {
      type: "review",
      url: { resource: "https://www.bbc.co.uk/music/reviews/rvp7" },
    },
    {
      type: "wikidata",
      url: { resource: "https://www.wikidata.org/wiki/Q202996" },
    },
  ],
  genres: [
    { name: "art rock", count: 7 },
    { name: "alternative rock", count: 12 },
  ],
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createMusicBrainzClient - getArtistDetails", () => {
  it("requests url-rels and genres and parses wikidata id and genres", async () => {
    fetchMock.mockResolvedValue(jsonResponse(radioheadBody()));

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result).toStrictEqual({
      ok: true,
      value: {
        mbid: RADIOHEAD_MBID,
        name: "Radiohead",
        wikidataId: "Q44190",
        discogsId: 3840,
        genres: [
          { name: "rock", count: 9 },
          { name: "alternative rock", count: 24 },
          { name: "art rock", count: 15 },
        ],
      },
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      `https://musicbrainz.org/ws/2/artist/${RADIOHEAD_MBID}`,
    );
    expect(url.searchParams.get("inc")).toBe("url-rels+genres");
    expect(url.searchParams.get("fmt")).toBe("json");
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    });
  });

  it("omits discogsId when the relation URL does not match the artist entity", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        radioheadBody({
          relations: [
            {
              type: "discogs",
              url: { resource: "https://www.discogs.com/master/21491" },
            },
          ],
        }),
      ),
    );

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result.ok && "discogsId" in result.value).toBe(false);
  });

  it("omits wikidataId when there is no wikidata relation", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        radioheadBody({
          relations: [
            {
              type: "discogs",
              url: { resource: "https://www.discogs.com/artist/3840" },
            },
          ],
        }),
      ),
    );

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result.ok && "wikidataId" in result.value).toBe(false);
    expect(result.ok && result.value.name).toBe("Radiohead");
  });

  it("omits wikidataId and genres when relations and genres are missing", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ id: RADIOHEAD_MBID, name: "Radiohead" }),
    );

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result).toStrictEqual({
      ok: true,
      value: { mbid: RADIOHEAD_MBID, name: "Radiohead", genres: [] },
    });
  });

  it("ignores malformed wikidata URLs and takes the first valid one", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        radioheadBody({
          relations: [
            {
              type: "wikidata",
              url: { resource: "https://www.wikidata.org/wiki/Special:Q1" },
            },
            { type: "wikidata", url: { resource: 44190 } },
            { type: "wikidata" },
            {
              type: "wikidata",
              url: { resource: "https://www.wikidata.org/wiki/Q44190x" },
            },
            {
              type: "discogs",
              url: { resource: "https://www.wikidata.org/wiki/Q999" },
            },
            {
              type: "wikidata",
              url: { resource: "https://www.wikidata.org/wiki/Q44190" },
            },
          ],
        }),
      ),
    );

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result.ok && result.value.wikidataId).toBe("Q44190");
  });

  it("omits wikidataId when the only wikidata relation is malformed", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        radioheadBody({
          relations: [
            {
              type: "wikidata",
              url: { resource: "https://example.com/wiki/Q44190" },
            },
          ],
        }),
      ),
    );

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result.ok && "wikidataId" in result.value).toBe(false);
  });

  it("skips malformed genre entries and keeps source order", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        radioheadBody({
          genres: [
            { name: "trip hop", count: 2 },
            { name: "", count: 5 },
            { name: "electronic", count: "7" },
            { count: 3 },
            "rock",
            null,
            { name: "experimental", count: 11 },
          ],
        }),
      ),
    );

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result.ok && result.value.genres).toStrictEqual([
      { name: "trip hop", count: 2 },
      { name: "experimental", count: 11 },
    ]);
  });

  it("maps 404 to NotFoundError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "Not Found" }, 404));

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(!result.ok && result.error.type).toBe("NotFoundError");
  });

  it("maps HTTP 500 to ApiError", async () => {
    fetchMock.mockResolvedValue(textResponse("boom", 500));

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 500,
        message: "MusicBrainz responded with status 500",
      },
    });
  });

  it("maps broken JSON to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse("{not json"));

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it.each([
    ["a missing id", { name: "Radiohead" }],
    ["a missing name", { id: RADIOHEAD_MBID }],
    ["a non-object body", ["Radiohead"]],
  ])("maps %s to ParseError", async (_label, body) => {
    fetchMock.mockResolvedValue(jsonResponse(body));

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getArtistDetails(RADIOHEAD_MBID);

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });
});

describe("createMusicBrainzClient - getReleaseGroupDetails", () => {
  it("requests url-rels and genres and parses title, wikidata id and genres", async () => {
    fetchMock.mockResolvedValue(jsonResponse(okComputerBody));

    const result = await makeClient().getReleaseGroupDetails(OK_COMPUTER_MBID);

    expect(result).toStrictEqual({
      ok: true,
      value: {
        mbid: OK_COMPUTER_MBID,
        name: "OK Computer",
        wikidataId: "Q202996",
        discogsId: 21491,
        genres: [
          { name: "art rock", count: 7 },
          { name: "alternative rock", count: 12 },
        ],
      },
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      `https://musicbrainz.org/ws/2/release-group/${OK_COMPUTER_MBID}`,
    );
    expect(url.searchParams.get("inc")).toBe("url-rels+genres");
    expect(url.searchParams.get("fmt")).toBe("json");
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      "User-Agent": USER_AGENT,
    });
  });

  it("omits discogsId when the relation URL does not match a master", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ...okComputerBody,
        relations: [
          {
            type: "discogs",
            url: { resource: "https://www.discogs.com/release/42" },
          },
        ],
      }),
    );

    const result = await makeClient().getReleaseGroupDetails(OK_COMPUTER_MBID);

    expect(result.ok && "discogsId" in result.value).toBe(false);
  });

  it("maps a body with name but no title to ParseError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ id: OK_COMPUTER_MBID, name: "OK Computer" }),
    );

    const result = await makeClient().getReleaseGroupDetails(OK_COMPUTER_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps 404 to NotFoundError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "Not Found" }, 404));

    const result = await makeClient().getReleaseGroupDetails(OK_COMPUTER_MBID);

    expect(!result.ok && result.error.type).toBe("NotFoundError");
  });

  it("maps HTTP 500 to ApiError", async () => {
    fetchMock.mockResolvedValue(textResponse("boom", 500));

    const result = await makeClient().getReleaseGroupDetails(OK_COMPUTER_MBID);

    expect(!result.ok && result.error.type).toBe("ApiError");
  });

  it("maps broken JSON to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse("{not json"));

    const result = await makeClient().getReleaseGroupDetails(OK_COMPUTER_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getReleaseGroupDetails(OK_COMPUTER_MBID);

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });
});

describe("createMusicBrainzClient - searchReleaseGroup", () => {
  it("maps release groups and sends an escaped releasegroup and artist query", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        count: 3,
        "release-groups": [
          {
            id: "0b3a4e1c-0000-4000-8000-000000000002",
            title: "OK Computer OKNOTOK 1997 2017",
            score: "71",
            "artist-credit": [{ name: "Radiohead" }],
          },
          {
            id: OK_COMPUTER_MBID,
            title: "OK Computer",
            score: 100,
            "artist-credit": [
              { name: "Radiohead", artist: { id: RADIOHEAD_MBID } },
            ],
          },
          { id: "broken", title: "No credit", score: 50 },
        ],
      }),
    );

    const result = await makeClient().searchReleaseGroup(
      "Radiohead",
      'OK "Computer"',
      3,
    );

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          mbid: "0b3a4e1c-0000-4000-8000-000000000002",
          title: "OK Computer OKNOTOK 1997 2017",
          artist: "Radiohead",
          score: 71,
        },
        {
          mbid: OK_COMPUTER_MBID,
          title: "OK Computer",
          artist: "Radiohead",
          score: 100,
        },
      ],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://musicbrainz.org/ws/2/release-group",
    );
    expect(url.searchParams.get("query")).toBe(
      'releasegroup:"OK \\"Computer\\"" AND artist:"Radiohead"',
    );
    expect(url.searchParams.get("limit")).toBe("3");
    expect(url.searchParams.get("fmt")).toBe("json");
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      "User-Agent": USER_AGENT,
    });
  });

  it("uses the default limit of 5", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ "release-groups": [] }));

    await makeClient().searchReleaseGroup("Radiohead", "OK Computer");

    expect(requestUrl().searchParams.get("limit")).toBe("5");
  });

  it.each([
    ["artist", " ", "OK Computer"],
    ["album", "Radiohead", ""],
  ])(
    "returns an empty list without a request for a blank %s",
    async (_label, artist, album) => {
      const result = await makeClient().searchReleaseGroup(artist, album);

      expect(result).toStrictEqual({ ok: true, value: [] });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("maps a body without release-groups to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ recordings: [] }));

    const result = await makeClient().searchReleaseGroup(
      "Radiohead",
      "OK Computer",
    );

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps HTTP 500 to ApiError", async () => {
    fetchMock.mockResolvedValue(textResponse("boom", 500));

    const result = await makeClient().searchReleaseGroup(
      "Radiohead",
      "OK Computer",
    );

    expect(!result.ok && result.error.type).toBe("ApiError");
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().searchReleaseGroup(
      "Radiohead",
      "OK Computer",
    );

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });
});
