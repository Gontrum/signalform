import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createDeezerClient } from "./client.js";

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
  text: async () => text,
});

const requestUrl = (): URL => new URL(String(fetchMock.mock.calls[0]?.[0]));

const makeClient = (): ReturnType<typeof createDeezerClient> =>
  createDeezerClient({ timeout: 5000 });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createDeezerClient - searchPlaylists", () => {
  it("maps id, title, track count and link and sends q and limit", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 49907803,
            title: "Trip Hop",
            nb_tracks: 71,
            link: "https://www.deezer.com/playlist/49907803",
            public: true,
          },
          { id: 1234, title: "Trip Hop Classics", nb_tracks: 40 },
        ],
        total: 2,
      }),
    );

    const result = await makeClient().searchPlaylists("trip hop & dub", 2);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          id: 49907803,
          title: "Trip Hop",
          nbTracks: 71,
          link: "https://www.deezer.com/playlist/49907803",
        },
        {
          id: 1234,
          title: "Trip Hop Classics",
          nbTracks: 40,
          link: "https://www.deezer.com/playlist/1234",
        },
      ],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://api.deezer.com/search/playlist",
    );
    expect(url.searchParams.get("q")).toBe("trip hop & dub");
    expect(url.searchParams.get("limit")).toBe("2");
  });

  it.each(["", "   ", "x".repeat(101)])(
    "rejects query %j without a request",
    async (query) => {
      const result = await makeClient().searchPlaylists(query, 10);

      expect(!result.ok && result.error.type).toBe("NotFoundError");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("trims the query and accepts exactly 100 characters", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [] }));

    const query = "x".repeat(100);
    const result = await makeClient().searchPlaylists(`  ${query} `, 5);

    expect(result).toStrictEqual({ ok: true, value: [] });
    expect(requestUrl().searchParams.get("q")).toBe(query);
  });

  it("skips playlists missing id, title or track count", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          { title: "No id", nb_tracks: 3 },
          { id: 2, nb_tracks: 3 },
          { id: 3, title: "No count" },
          { id: 4, title: "", nb_tracks: 3 },
          "junk",
          { id: 5, title: "Kept", nb_tracks: 0 },
        ],
      }),
    );

    const result = await makeClient().searchPlaylists("x", 10);

    expect(result.ok && result.value.map((p) => p.id)).toStrictEqual([5]);
  });

  it("maps a Deezer quota body error to RateLimitError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: 4, message: "Quota limit exceeded" } }),
    );

    const result = await makeClient().searchPlaylists("x", 10);

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "RateLimitError", message: "Quota limit exceeded" },
    });
  });
});

describe("createDeezerClient - getPlaylistTracks", () => {
  it("maps tracks with the shared parser and defaults index to 0", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 3135556,
            title: "Teardrop",
            duration: 330,
            rank: 812345,
            link: "https://www.deezer.com/track/3135556",
            artist: { id: 2, name: "Massive Attack" },
          },
          {
            id: 77,
            title: "Glory Box",
            duration: 301,
            rank: 701000,
            artist: { name: "Portishead" },
          },
          { id: 78, title: "No artist", duration: 200, rank: 1 },
        ],
      }),
    );

    const result = await makeClient().getPlaylistTracks(49907803, 25);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          id: 3135556,
          title: "Teardrop",
          artistName: "Massive Attack",
          durationSec: 330,
          rank: 812345,
          link: "https://www.deezer.com/track/3135556",
        },
        {
          id: 77,
          title: "Glory Box",
          artistName: "Portishead",
          durationSec: 301,
          rank: 701000,
          link: "https://www.deezer.com/track/77",
        },
      ],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://api.deezer.com/playlist/49907803/tracks",
    );
    expect(url.searchParams.get("limit")).toBe("25");
    expect(url.searchParams.get("index")).toBe("0");
  });

  it("sends an explicit index for paging", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [] }));

    await makeClient().getPlaylistTracks(49907803, 25, 50);

    expect(requestUrl().searchParams.get("index")).toBe("50");
  });

  it.each([0, -1, 1.5, Number.NaN])(
    "rejects playlist id %s without a request",
    async (playlistId) => {
      const result = await makeClient().getPlaylistTracks(playlistId, 10);

      expect(result).toStrictEqual({
        ok: false,
        error: {
          type: "NotFoundError",
          message: `Invalid Deezer playlist id: ${String(playlistId)}`,
        },
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("maps a Deezer no-data body error to NotFoundError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: 800, message: "no data" } }),
    );

    const result = await makeClient().getPlaylistTracks(1, 10);

    expect(!result.ok && result.error.type).toBe("NotFoundError");
  });
});

describe("createDeezerClient - playlist errors", () => {
  it("maps a non-2xx status to ApiError", async () => {
    fetchMock.mockResolvedValue(textResponse("", 500));

    const result = await makeClient().searchPlaylists("x", 10);

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 500,
        message: "Deezer responded with status 500",
      },
    });
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getPlaylistTracks(1, 10);

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });

  it("maps malformed JSON to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse("{not json"));

    const result = await makeClient().searchPlaylists("x", 10);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps a body without data to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ total: 0 }));

    const result = await makeClient().getPlaylistTracks(1, 10);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});
