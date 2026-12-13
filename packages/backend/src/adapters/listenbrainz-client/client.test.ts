import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createListenBrainzClient } from "./client.js";
import {
  SIMILAR_ARTISTS_ALGORITHM,
  SIMILAR_RECORDINGS_ALGORITHM,
} from "./algorithms.js";

const fetchMock = vi.fn();

const ARTIST_MBID = "7944ed53-2a58-4035-9b93-140a71e41c34";
const RECORDING_MBID = "1d2e1c8a-6b1b-4c0b-9c6c-2f3a4b5c6d7e";

const jsonResponse = (
  body: unknown,
  status = 200,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status,
  text: async () => JSON.stringify(body),
});

const textResponse = (
  text: string,
  status = 200,
): {
  readonly status: number;
  readonly text: () => Promise<string>;
} => ({
  status,
  text: vi.fn(async () => text),
});

const requestUrl = (): URL => new URL(String(fetchMock.mock.calls[0]?.[0]));

const makeClient = (): ReturnType<typeof createListenBrainzClient> =>
  createListenBrainzClient({ timeout: 5000 });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createListenBrainzClient - mapping", () => {
  it("getSimilarArtists maps mbid, name and score from Labs", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          artist_mbid: "aaaaaaaa-0000-4000-8000-000000000001",
          name: "The Police",
          score: 3421,
          reference_mbid: ARTIST_MBID,
          type: "Group",
        },
        {
          artist_mbid: "aaaaaaaa-0000-4000-8000-000000000002",
          name: "Peter Gabriel",
          score: 980,
          reference_mbid: ARTIST_MBID,
        },
      ]),
    );

    const result = await makeClient().getSimilarArtists(ARTIST_MBID);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          mbid: "aaaaaaaa-0000-4000-8000-000000000001",
          name: "The Police",
          score: 3421,
        },
        {
          mbid: "aaaaaaaa-0000-4000-8000-000000000002",
          name: "Peter Gabriel",
          score: 980,
        },
      ],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://labs.api.listenbrainz.org/similar-artists/json",
    );
    expect(url.searchParams.get("artist_mbids")).toBe(ARTIST_MBID);
    expect(url.searchParams.get("algorithm")).toBe(SIMILAR_ARTISTS_ALGORITHM);
  });

  it("getSimilarRecordings maps recording name, artist credit and score", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          recording_mbid: "bbbbbbbb-0000-4000-8000-000000000001",
          recording_name: "Every Breath You Take",
          artist_credit_name: "The Police",
          score: 77,
          reference_mbid: RECORDING_MBID,
        },
      ]),
    );

    const result = await makeClient().getSimilarRecordings(RECORDING_MBID);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          mbid: "bbbbbbbb-0000-4000-8000-000000000001",
          name: "Every Breath You Take",
          artist: "The Police",
          score: 77,
        },
      ],
    });
    const url = requestUrl();
    expect(url.pathname).toBe("/similar-recordings/json");
    expect(url.searchParams.get("recording_mbids")).toBe(RECORDING_MBID);
    expect(url.searchParams.get("algorithm")).toBe(
      SIMILAR_RECORDINGS_ALGORITHM,
    );
  });

  it("getTopRecordingsForArtist maps counts and optional length", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          recording_mbid: "cccccccc-0000-4000-8000-000000000001",
          recording_name: "Shape of My Heart",
          artist_name: "Sting",
          total_listen_count: 120456,
          total_user_count: 8123,
          length: 279000,
        },
        {
          recording_mbid: "cccccccc-0000-4000-8000-000000000002",
          recording_name: "Desert Rose",
          artist_name: "Sting",
          total_listen_count: 90001,
          total_user_count: 7001,
          length: null,
        },
        {
          recording_mbid: null,
          recording_name: "Unmatched",
          artist_name: "Sting",
          total_listen_count: 5,
          total_user_count: 1,
        },
      ]),
    );

    const result = await makeClient().getTopRecordingsForArtist(ARTIST_MBID);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          mbid: "cccccccc-0000-4000-8000-000000000001",
          name: "Shape of My Heart",
          artist: "Sting",
          listenCount: 120456,
          userCount: 8123,
          lengthMs: 279000,
        },
        {
          mbid: "cccccccc-0000-4000-8000-000000000002",
          name: "Desert Rose",
          artist: "Sting",
          listenCount: 90001,
          userCount: 7001,
        },
      ],
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      `https://api.listenbrainz.org/1/popularity/top-recordings-for-artist/${ARTIST_MBID}`,
    );
  });

  it("getTopReleaseGroupsForArtist maps nested release group and artist names", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          release_group_mbid: "dddddddd-0000-4000-8000-000000000001",
          release_group: { name: "Ten Summoner's Tales", type: "Album" },
          artist: { name: "Sting", artist_mbids: [ARTIST_MBID] },
          total_listen_count: 300123,
        },
        {
          release_group_mbid: "dddddddd-0000-4000-8000-000000000002",
          release_group: { name: "Missing count" },
          artist: { name: "Sting" },
        },
      ]),
    );

    const result = await makeClient().getTopReleaseGroupsForArtist(ARTIST_MBID);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          mbid: "dddddddd-0000-4000-8000-000000000001",
          name: "Ten Summoner's Tales",
          artist: "Sting",
          listenCount: 300123,
        },
      ],
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      `https://api.listenbrainz.org/1/popularity/top-release-groups-for-artist/${ARTIST_MBID}`,
    );
  });

  it("uses custom base and Labs URLs", async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));
    const client = createListenBrainzClient({
      timeout: 5000,
      baseUrl: "http://lb.test/1/",
      labsBaseUrl: "http://labs.test",
    });

    await client.getTopRecordingsForArtist(ARTIST_MBID);
    await client.getSimilarArtists(ARTIST_MBID);

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      `http://lb.test/1/popularity/top-recordings-for-artist/${ARTIST_MBID}`,
    );
    expect(String(fetchMock.mock.calls[1]?.[0])).toMatch(
      /^http:\/\/labs\.test\/similar-artists\/json\?/,
    );
  });
});

describe("createListenBrainzClient - MBID validation", () => {
  it.each([
    "",
    "not-a-uuid",
    `${ARTIST_MBID}/../../admin`,
    `${ARTIST_MBID}&algorithm=evil`,
    "7944ed53-2a58-4035-9b93-140a71e41c3",
  ])("rejects %j without making a request", async (mbid) => {
    const client = makeClient();

    const results = await Promise.all([
      client.getSimilarArtists(mbid),
      client.getSimilarRecordings(mbid),
      client.getTopRecordingsForArtist(mbid),
      client.getTopReleaseGroupsForArtist(mbid),
    ]);

    expect(
      results.map((result) => !result.ok && result.error.type),
    ).toStrictEqual([
      "NotFoundError",
      "NotFoundError",
      "NotFoundError",
      "NotFoundError",
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("createListenBrainzClient - errors", () => {
  it("maps an HTML 400 to ApiError without reading the body", async () => {
    const response = textResponse(
      "<!doctype html><title>400 Bad Request</title>",
      400,
    );
    fetchMock.mockResolvedValue(response);

    const result = await makeClient().getSimilarArtists(ARTIST_MBID);

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 400,
        message: "ListenBrainz responded with status 400",
      },
    });
    expect(response.text).not.toHaveBeenCalled();
  });

  it("maps HTTP 429 to RateLimitError", async () => {
    fetchMock.mockResolvedValue(textResponse("", 429));

    const result = await makeClient().getTopRecordingsForArtist(ARTIST_MBID);

    expect(!result.ok && result.error.type).toBe("RateLimitError");
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getSimilarRecordings(RECORDING_MBID);

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });

  it("maps a fetch failure to NetworkError", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    const result = await makeClient().getSimilarArtists(ARTIST_MBID);

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "NetworkError", message: "fetch failed" },
    });
  });

  it("maps a failure while reading the body to NetworkError", async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      text: async () => Promise.reject(new Error("socket hang up")),
    });

    const result = await makeClient().getSimilarArtists(ARTIST_MBID);

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "NetworkError", message: "socket hang up" },
    });
  });

  it("maps malformed JSON to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse("{"));

    const result = await makeClient().getSimilarArtists(ARTIST_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps an empty body to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse(""));

    const result = await makeClient().getTopReleaseGroupsForArtist(ARTIST_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps a non-array body to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ payload: [] }));

    const result = await makeClient().getTopRecordingsForArtist(ARTIST_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});
