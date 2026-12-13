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

describe("createDeezerClient - mapping", () => {
  it("searchArtists maps id, name and link and sends q and limit", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 1176,
            name: "Sting",
            link: "https://www.deezer.com/artist/1176",
            nb_fan: 100,
          },
          {
            id: 99,
            name: "Sting & The Police",
            link: "https://www.deezer.com/artist/99",
          },
        ],
        total: 2,
      }),
    );

    const result = await makeClient().searchArtists("Sting", 2);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        { id: 1176, name: "Sting", link: "https://www.deezer.com/artist/1176" },
        {
          id: 99,
          name: "Sting & The Police",
          link: "https://www.deezer.com/artist/99",
        },
      ],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://api.deezer.com/search/artist",
    );
    expect(url.searchParams.get("q")).toBe("Sting");
    expect(url.searchParams.get("limit")).toBe("2");
  });

  it("getArtistTopTracks maps artist name, duration, rank and link", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 3135556,
            title: "Fields of Gold",
            duration: 219,
            rank: 812345,
            link: "https://www.deezer.com/track/3135556",
            artist: { id: 1176, name: "Sting" },
          },
        ],
        total: 1,
      }),
    );

    const result = await makeClient().getArtistTopTracks(1176, 10);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          id: 3135556,
          title: "Fields of Gold",
          artistName: "Sting",
          durationSec: 219,
          rank: 812345,
          link: "https://www.deezer.com/track/3135556",
        },
      ],
    });
    const url = requestUrl();
    expect(url.pathname).toBe("/artist/1176/top");
    expect(url.searchParams.get("limit")).toBe("10");
  });

  it("getRelatedArtists requests the related endpoint and maps artists", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 7,
            name: "The Police",
            link: "https://www.deezer.com/artist/7",
          },
        ],
      }),
    );

    const result = await makeClient().getRelatedArtists(1176, 20);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        { id: 7, name: "The Police", link: "https://www.deezer.com/artist/7" },
      ],
    });
    expect(requestUrl().pathname).toBe("/artist/1176/related");
    expect(requestUrl().searchParams.get("limit")).toBe("20");
  });

  it("getArtistRadio builds the track link because radio items have none", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 555,
            title: "Roxanne",
            duration: 192,
            rank: 700000,
            artist: { id: 7, name: "The Police" },
          },
        ],
      }),
    );

    const result = await makeClient().getArtistRadio(1176, 25);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          id: 555,
          title: "Roxanne",
          artistName: "The Police",
          durationSec: 192,
          rank: 700000,
          link: "https://www.deezer.com/track/555",
        },
      ],
    });
    expect(requestUrl().pathname).toBe("/artist/1176/radio");
  });

  it("getArtistAlbums maps fans, record type and release date", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 302127,
            title: "Ten Summoner's Tales",
            link: "https://www.deezer.com/album/302127",
            fans: 41234,
            record_type: "album",
            release_date: "1993-03-09",
          },
          {
            id: 8,
            title: "Demo",
            fans: 3,
            record_type: "single",
          },
        ],
      }),
    );

    const result = await makeClient().getArtistAlbums(1176, 50);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          id: 302127,
          title: "Ten Summoner's Tales",
          link: "https://www.deezer.com/album/302127",
          fans: 41234,
          recordType: "album",
          releaseDate: "1993-03-09",
        },
        {
          id: 8,
          title: "Demo",
          link: "https://www.deezer.com/album/8",
          fans: 3,
          recordType: "single",
        },
      ],
    });
    expect(requestUrl().pathname).toBe("/artist/1176/albums");
  });

  it("skips entries missing required fields instead of failing the list", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          { id: 1, title: "No artist", duration: 100, rank: 1 },
          { title: "No id", duration: 100, rank: 1, artist: { name: "A" } },
          { id: 2, title: "No rank", duration: 100, artist: { name: "A" } },
          "not-an-object",
          {
            id: 3,
            title: "Complete",
            duration: 100,
            rank: 5,
            artist: { name: "A" },
          },
        ],
      }),
    );

    const result = await makeClient().getArtistTopTracks(1, 10);

    expect(result.ok && result.value.map((track) => track.id)).toStrictEqual([
      3,
    ]);
  });

  it("uses a custom baseUrl", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [] }));

    await createDeezerClient({
      timeout: 5000,
      baseUrl: "http://localhost:4000/",
    }).getArtistTopTracks(1, 5);

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "http://localhost:4000/artist/1/top?limit=5",
    );
  });
});

describe("createDeezerClient - errors", () => {
  it("maps body error code 800 to NotFoundError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        error: { type: "DataException", message: "no data", code: 800 },
      }),
    );

    const result = await makeClient().getArtistTopTracks(999999999, 10);

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "NotFoundError", message: "no data" },
    });
  });

  it("maps body error code 4 to RateLimitError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        error: {
          type: "Exception",
          message: "Quota limit exceeded",
          code: 4,
        },
      }),
    );

    const result = await makeClient().searchArtists("x", 1);

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "RateLimitError", message: "Quota limit exceeded" },
    });
  });

  it("maps any other body error code to ApiError with that code", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        error: { type: "ParameterException", message: "Wrong id", code: 501 },
      }),
    );

    const result = await makeClient().getArtistAlbums(1, 10);

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "ApiError", code: 501, message: "Wrong id" },
    });
  });

  it("maps HTTP 429 to RateLimitError", async () => {
    fetchMock.mockResolvedValue(textResponse("slow down", 429));

    const result = await makeClient().getRelatedArtists(1, 10);

    expect(!result.ok && result.error.type).toBe("RateLimitError");
  });

  it("maps other non-2xx statuses to ApiError with the status", async () => {
    fetchMock.mockResolvedValue(textResponse("<html>oops</html>", 502));

    const result = await makeClient().getArtistRadio(1, 10);

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 502,
        message: "Deezer responded with status 502",
      },
    });
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().searchArtists("x", 1);

    expect(!result.ok && result.error.type).toBe("TimeoutError");
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("maps a fetch failure to NetworkError with its message", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    const result = await makeClient().searchArtists("x", 1);

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "NetworkError", message: "fetch failed" },
    });
  });

  it("maps malformed JSON to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse("{not json"));

    const result = await makeClient().searchArtists("x", 1);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps an empty body to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse(""));

    const result = await makeClient().searchArtists("x", 1);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps a body without a data array to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ total: 0 }));

    const result = await makeClient().getArtistTopTracks(1, 1);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("rejects a non-positive or fractional artist id without a request", async () => {
    const client = makeClient();

    const results = await Promise.all([
      client.getArtistTopTracks(0, 10),
      client.getArtistAlbums(-5, 10),
      client.getArtistRadio(1.5, 10),
      client.getRelatedArtists(Number.NaN, 10),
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

describe("createDeezerClient - throttling", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("spaces consecutive requests by at least 100 ms", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const startedAt = vi.fn<(time: number) => void>();
    fetchMock.mockImplementation(async () => {
      startedAt(Date.now());
      return jsonResponse({ data: [] });
    });
    const client = makeClient();

    const pending = Promise.all([
      client.searchArtists("a", 1),
      client.searchArtists("b", 1),
    ]);
    await vi.advanceTimersByTimeAsync(100);
    await pending;

    expect(startedAt.mock.calls.map(([time]) => time)).toStrictEqual([0, 100]);
  });
});
