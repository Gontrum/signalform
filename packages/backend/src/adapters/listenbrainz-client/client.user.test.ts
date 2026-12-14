import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Result } from "@signalform/shared";
import { createListenBrainzClient } from "./client.js";
import type { ListenBrainzError } from "./types.js";

const fetchMock = vi.fn();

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
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status,
  text: vi.fn(async () => text),
});

const requestUrl = (): URL => new URL(String(fetchMock.mock.calls[0]?.[0]));

const makeClient = (): ReturnType<typeof createListenBrainzClient> =>
  createListenBrainzClient({ timeout: 5000 });

const mbid = (n: number): string =>
  `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Call = (
  client: ReturnType<typeof createListenBrainzClient>,
) => Promise<Result<unknown, ListenBrainzError>>;

const topArtists: Call = (c) => c.getUserTopArtists("rob", "all_time", 25);
const topRecordings: Call = (c) => c.getUserTopRecordings("rob", "month", 25);
const listens: Call = (c) => c.getUserListens("rob", 50);
const loved: Call = (c) => c.getUserLovedFeedback("rob", 50);
const recommendations: Call = (c) => c.getCfRecommendations("rob", 100);

const userCalls: readonly (readonly [string, Call])[] = [
  ["getUserTopArtists", topArtists],
  ["getUserTopRecordings", topRecordings],
  ["getUserListens", listens],
  ["getUserLovedFeedback", loved],
  ["getCfRecommendations", recommendations],
];

describe("createListenBrainzClient - getUserTopArtists", () => {
  it("maps name, optional mbid and listen count and sends range and count", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        payload: {
          artists: [
            {
              artist_name: "Portishead",
              artist_mbid: mbid(7).toUpperCase(),
              listen_count: 42,
            },
            {
              artist_name: "Massive Attack",
              artist_mbid: null,
              listen_count: 99,
            },
            { artist_name: "", listen_count: 5 },
            { artist_name: "No Count" },
          ],
          range: "all_time",
          user_id: "rob",
        },
      }),
    );

    const result = await makeClient().getUserTopArtists("rob", "all_time", 25);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        { name: "Portishead", mbid: mbid(7), listenCount: 42 },
        { name: "Massive Attack", listenCount: 99 },
      ],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://api.listenbrainz.org/1/stats/user/rob/artists",
    );
    expect(url.searchParams.get("range")).toBe("all_time");
    expect(url.searchParams.get("count")).toBe("25");
  });

  it("encodes the user name as a single path segment", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ payload: { artists: [] } }));

    await makeClient().getUserTopArtists(" a/b?c ", "week", 10);

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://api.listenbrainz.org/1/stats/user/a%2Fb%3Fc/artists?range=week&count=10",
    );
  });
});

describe("createListenBrainzClient - getUserTopRecordings", () => {
  it("maps track, artist, album, mbid and listen count", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        payload: {
          recordings: [
            {
              track_name: "Roads",
              artist_name: "Portishead",
              release_name: "Dummy",
              recording_mbid: mbid(3),
              listen_count: 17,
              artist_mbids: [],
            },
            {
              track_name: "Teardrop",
              artist_name: "Massive Attack",
              recording_mbid: "not-a-uuid",
              listen_count: 31,
            },
            { track_name: "No Artist", listen_count: 3 },
          ],
        },
      }),
    );

    const result = await makeClient().getUserTopRecordings("rob", "month", 25);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          name: "Roads",
          artist: "Portishead",
          album: "Dummy",
          mbid: mbid(3),
          listenCount: 17,
        },
        { name: "Teardrop", artist: "Massive Attack", listenCount: 31 },
      ],
    });
    const url = requestUrl();
    expect(url.pathname).toBe("/1/stats/user/rob/recordings");
    expect(url.searchParams.get("range")).toBe("month");
    expect(url.searchParams.get("count")).toBe("25");
  });
});

describe("createListenBrainzClient - getUserListens", () => {
  it("adds max_ts to paginated listen requests", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ payload: { listens: [] } }));

    await makeClient().getUserListens("rob", 100, 1765630000);

    expect(requestUrl().searchParams.get("count")).toBe("100");
    expect(requestUrl().searchParams.get("max_ts")).toBe("1765630000");
  });

  it("maps timestamp, track metadata and mapped recording mbid", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        payload: {
          count: 3,
          listens: [
            {
              listened_at: 1765630000,
              track_metadata: {
                artist_name: "Burial",
                track_name: "Archangel",
                release_name: "Untrue",
                mbid_mapping: { recording_mbid: mbid(9), artist_mbids: [] },
              },
            },
            {
              listened_at: 1765620000,
              track_metadata: {
                artist_name: "Burial",
                track_name: "Near Dark",
              },
            },
            { listened_at: 1765610000 },
            {
              track_metadata: { artist_name: "Burial", track_name: "No Time" },
            },
          ],
        },
      }),
    );

    const result = await makeClient().getUserListens("rob", 50);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          listenedAt: 1765630000,
          artist: "Burial",
          track: "Archangel",
          album: "Untrue",
          recordingMbid: mbid(9),
        },
        { listenedAt: 1765620000, artist: "Burial", track: "Near Dark" },
      ],
    });
    const url = requestUrl();
    expect(url.pathname).toBe("/1/user/rob/listens");
    expect(url.searchParams.get("count")).toBe("50");
  });

  it("maps 204 to ParseError because listens never answer without content", async () => {
    fetchMock.mockResolvedValue(textResponse("", 204));

    const result = await makeClient().getUserListens("rob", 50);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});

describe("createListenBrainzClient - getUserLovedFeedback", () => {
  it("maps loved entries and drops entries without track metadata", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        feedback: [
          {
            recording_mbid: mbid(4),
            recording_msid: "msid-1",
            score: 1,
            created: 1765000000,
            track_metadata: {
              artist_name: "Bonobo",
              track_name: "Kerala",
              release_name: "Migration",
            },
          },
          {
            recording_mbid: null,
            recording_msid: "msid-2",
            score: 1,
            created: 1764000000,
            track_metadata: { artist_name: "Bonobo", track_name: "Cirrus" },
          },
          {
            recording_mbid: mbid(5),
            recording_msid: null,
            score: 1,
            created: 1763000000,
          },
        ],
        total_count: 3,
        offset: 0,
        count: 3,
      }),
    );

    const result = await makeClient().getUserLovedFeedback("rob", 50);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          artist: "Bonobo",
          track: "Kerala",
          album: "Migration",
          recordingMbid: mbid(4),
          recordingMsid: "msid-1",
          lovedAt: 1765000000,
        },
        {
          artist: "Bonobo",
          track: "Cirrus",
          recordingMsid: "msid-2",
          lovedAt: 1764000000,
        },
      ],
    });
    const url = requestUrl();
    expect(url.pathname).toBe("/1/feedback/user/rob/get-feedback");
    expect(url.searchParams.get("score")).toBe("1");
    expect(url.searchParams.get("count")).toBe("50");
    expect(url.searchParams.get("metadata")).toBe("true");
  });

  it("maps a body without a feedback array to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ payload: { feedback: [] } }));

    const result = await makeClient().getUserLovedFeedback("rob", 50);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});

describe("createListenBrainzClient - getCfRecommendations", () => {
  it("maps recording mbids and scores and skips invalid entries", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        payload: {
          mbids: [
            { recording_mbid: mbid(2), score: 0.41 },
            { recording_mbid: mbid(1).toUpperCase(), score: 0.87 },
            { recording_mbid: "bogus", score: 0.99 },
            { recording_mbid: mbid(6) },
          ],
          count: 4,
        },
      }),
    );

    const result = await makeClient().getCfRecommendations("rob", 100);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        { mbid: mbid(2), score: 0.41 },
        { mbid: mbid(1), score: 0.87 },
      ],
    });
    const url = requestUrl();
    expect(url.pathname).toBe("/1/cf/recommendation/user/rob/recording");
    expect(url.searchParams.get("count")).toBe("100");
  });
});

describe("createListenBrainzClient - user stats not computed", () => {
  it.each([
    ["getUserTopArtists", topArtists],
    ["getUserTopRecordings", topRecordings],
    ["getCfRecommendations", recommendations],
  ])("%s maps 204 to an empty list", async (_name, call) => {
    const response = textResponse("", 204);
    fetchMock.mockResolvedValue(response);

    const result = await call(makeClient());

    expect(result).toStrictEqual({ ok: true, value: [] });
    expect(response.text).not.toHaveBeenCalled();
  });
});

describe("createListenBrainzClient - user method errors", () => {
  it.each(userCalls)(
    "%s maps an unknown user 404 to ApiError",
    async (_name, call) => {
      fetchMock.mockResolvedValue(
        jsonResponse({ code: 404, error: "Cannot find user: rob" }, 404),
      );

      const result = await call(makeClient());

      expect(result).toStrictEqual({
        ok: false,
        error: {
          type: "ApiError",
          code: 404,
          message: "ListenBrainz responded with status 404",
        },
      });
    },
  );

  it.each(userCalls)("%s maps 429 to RateLimitError", async (_name, call) => {
    fetchMock.mockResolvedValue(textResponse("", 429));

    const result = await call(makeClient());

    expect(!result.ok && result.error).toMatchObject({
      type: "RateLimitError",
    });
  });

  it.each(userCalls)(
    "%s maps a timeout to TimeoutError",
    async (_name, call) => {
      fetchMock.mockRejectedValue(
        new DOMException("The operation timed out.", "TimeoutError"),
      );

      const result = await call(makeClient());

      expect(result).toStrictEqual({
        ok: false,
        error: {
          type: "TimeoutError",
          message: "ListenBrainz request timed out",
        },
      });
    },
  );

  it.each(userCalls)(
    "%s maps malformed JSON to ParseError",
    async (_name, call) => {
      fetchMock.mockResolvedValue(textResponse("{"));

      const result = await call(makeClient());

      expect(!result.ok && result.error).toMatchObject({
        type: "ParseError",
      });
    },
  );

  it.each(userCalls)(
    "%s maps an empty 200 body to ParseError",
    async (_name, call) => {
      fetchMock.mockResolvedValue(textResponse(""));

      const result = await call(makeClient());

      expect(!result.ok && result.error).toMatchObject({
        type: "ParseError",
      });
    },
  );

  it.each(userCalls)(
    "%s maps an unexpected shape to ParseError",
    async (_name, call) => {
      fetchMock.mockResolvedValue(jsonResponse({ payload: {} }));

      const result = await call(makeClient());

      expect(!result.ok && result.error).toMatchObject({
        type: "ParseError",
      });
    },
  );

  it("rejects a blank user without making a request", async () => {
    const client = makeClient();

    const results = await Promise.all([
      client.getUserTopArtists("  ", "all_time", 10),
      client.getUserTopRecordings("", "all_time", 10),
      client.getUserListens(" ", 10),
      client.getUserLovedFeedback("", 10),
      client.getCfRecommendations("", 10),
    ]);

    expect(results.map((r) => !r.ok && r.error.type)).toStrictEqual([
      "NotFoundError",
      "NotFoundError",
      "NotFoundError",
      "NotFoundError",
      "NotFoundError",
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
