import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createMusicBrainzClient, escapeLucene } from "./client.js";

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

const requestUrl = (index = 0): URL =>
  new URL(String(fetchMock.mock.calls[index]?.[0]));

const requestHeaders = (index = 0): unknown =>
  fetchMock.mock.calls[index]?.[1]?.headers;

const makeClient = (): ReturnType<typeof createMusicBrainzClient> =>
  createMusicBrainzClient({ timeout: 5000 });

const USER_AGENT = "Signalform ( https://github.com/Gontrum/signalform )";

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createMusicBrainzClient - searchArtist", () => {
  it("maps mbid, name and score and sends a quoted artist query", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        created: "2026-12-13T00:00:00.000Z",
        count: 2,
        artists: [
          {
            id: "7944ed53-2a58-4035-9b93-140a71e41c34",
            name: "Sting",
            score: 100,
          },
          {
            id: "0b3a4e1c-0000-4000-8000-000000000001",
            name: "Stingray",
            score: "62",
          },
        ],
      }),
    );

    const result = await makeClient().searchArtist("Sting", 3);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          mbid: "7944ed53-2a58-4035-9b93-140a71e41c34",
          name: "Sting",
          score: 100,
        },
        {
          mbid: "0b3a4e1c-0000-4000-8000-000000000001",
          name: "Stingray",
          score: 62,
        },
      ],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://musicbrainz.org/ws/2/artist",
    );
    expect(url.searchParams.get("query")).toBe('artist:"Sting"');
    expect(url.searchParams.get("limit")).toBe("3");
    expect(url.searchParams.get("fmt")).toBe("json");
  });

  it("defaults the limit to 5", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ artists: [] }));

    await makeClient().searchArtist("Sting");

    expect(requestUrl().searchParams.get("limit")).toBe("5");
  });

  it("sends the identifying User-Agent header", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ artists: [] }));

    await makeClient().searchArtist("Sting");

    expect(requestHeaders()).toMatchObject({ "User-Agent": USER_AGENT });
  });

  it("skips artists missing id, name or score", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        artists: [
          { name: "No id", score: 90 },
          { id: "b", score: 90 },
          { id: "c", name: "No score" },
          { id: "d", name: "Kept", score: 40 },
        ],
      }),
    );

    const result = await makeClient().searchArtist("x");

    expect(result.ok && result.value.map((a) => a.mbid)).toStrictEqual(["d"]);
  });

  it("returns an empty list for a blank name without a request", async () => {
    const result = await makeClient().searchArtist("   ");

    expect(result).toStrictEqual({ ok: true, value: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("createMusicBrainzClient - searchRecording", () => {
  it("maps title, first credited artist, score and length", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        recordings: [
          {
            id: "rec-1",
            title: "Fields of Gold",
            score: 98,
            length: 219000,
            "artist-credit": [
              { name: "Sting", artist: { name: "Sting (canonical)" } },
              { name: "Guest" },
            ],
          },
          {
            id: "rec-2",
            title: "Fields of Gold (live)",
            score: 71,
            "artist-credit": [{ name: "Sting" }],
          },
          { id: "rec-3", title: "No credit", score: 50 },
        ],
      }),
    );

    const result = await makeClient().searchRecording(
      "Sting",
      "Fields of Gold",
    );

    expect(result).toStrictEqual({
      ok: true,
      value: [
        {
          mbid: "rec-1",
          title: "Fields of Gold",
          artist: "Sting",
          score: 98,
          lengthMs: 219000,
        },
        {
          mbid: "rec-2",
          title: "Fields of Gold (live)",
          artist: "Sting",
          score: 71,
        },
      ],
    });
    const url = requestUrl();
    expect(url.pathname).toBe("/ws/2/recording");
    expect(url.searchParams.get("query")).toBe(
      'recording:"Fields of Gold" AND artist:"Sting"',
    );
    expect(url.searchParams.get("limit")).toBe("5");
    expect(requestHeaders()).toMatchObject({ "User-Agent": USER_AGENT });
  });

  it("returns an empty list without a request when artist or track is blank", async () => {
    const client = makeClient();

    const results = await Promise.all([
      client.searchRecording("", "Track"),
      client.searchRecording("Artist", " "),
    ]);

    expect(results).toStrictEqual([
      { ok: true, value: [] },
      { ok: true, value: [] },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("createMusicBrainzClient - Lucene escaping", () => {
  it("escapes every Lucene special character", () => {
    expect(escapeLucene('+-&&||!(){}[]^"~*?:\\/')).toBe(
      '\\+\\-\\&\\&\\|\\|\\!\\(\\)\\{\\}\\[\\]\\^\\"\\~\\*\\?\\:\\\\\\/',
    );
  });

  it("leaves ordinary names untouched", () => {
    expect(escapeLucene("Sigur Rós feat. Björk")).toBe("Sigur Rós feat. Björk");
  });

  it("cannot break out of the quoted phrase with a quote in the name", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ recordings: [] }));

    await makeClient().searchRecording('AC/DC" OR artist:"*', "T.N.T. (Live)");

    expect(requestUrl().searchParams.get("query")).toBe(
      'recording:"T.N.T. \\(Live\\)" AND artist:"AC\\/DC\\" OR artist\\:\\"\\*"',
    );
  });
});

describe("createMusicBrainzClient - errors", () => {
  it("maps other non-2xx statuses to ApiError with the status", async () => {
    fetchMock.mockResolvedValue(textResponse("bad query", 400));

    const result = await makeClient().searchArtist("Sting");

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 400,
        message: "MusicBrainz responded with status 400",
      },
    });
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().searchArtist("Sting");

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });

  it("maps a fetch failure to NetworkError", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    const result = await makeClient().searchRecording("a", "b");

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "NetworkError", message: "fetch failed" },
    });
  });

  it("maps malformed JSON to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse("{not json"));

    const result = await makeClient().searchArtist("Sting");

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps a 200 HTML browser-challenge page to RateLimitError without retrying", async () => {
    fetchMock.mockResolvedValue(
      textResponse("<!DOCTYPE html><title>Verifying your browser</title>"),
    );

    const result = await makeClient().searchArtist("Sting");

    expect(!result.ok && result.error.type).toBe("RateLimitError");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps a body without the expected list key to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ artists: [] }));

    const result = await makeClient().searchRecording("a", "b");

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});

describe("createMusicBrainzClient - throttling", () => {
  it("spaces consecutive requests by at least 1100 ms", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const startedAt = vi.fn<(time: number) => void>();
    fetchMock.mockImplementation(async () => {
      startedAt(Date.now());
      return jsonResponse({ artists: [] });
    });
    const client = makeClient();

    const pending = Promise.all([
      client.searchArtist("a"),
      client.searchArtist("b"),
    ]);
    await vi.advanceTimersByTimeAsync(1099);
    expect(startedAt.mock.calls.map(([time]) => time)).toStrictEqual([0]);
    await vi.advanceTimersByTimeAsync(1);
    await pending;

    expect(startedAt.mock.calls.map(([time]) => time)).toStrictEqual([0, 1100]);
  });
});

describe("createMusicBrainzClient - retry on 503", () => {
  const busy = (): ReturnType<typeof jsonResponse> =>
    jsonResponse(
      {
        error:
          "The MusicBrainz web server is currently busy. Please try again later.",
      },
      503,
    );

  const startClock = (): ReturnType<typeof vi.fn<(time: number) => void>> => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    return vi.fn<(time: number) => void>();
  };

  it("retries through the shared throttle and returns the mapped data", async () => {
    const startedAt = startClock();
    const responses = [
      busy(),
      jsonResponse({
        artists: [{ id: "mbid-sting", name: "Sting", score: 100 }],
      }),
    ];
    fetchMock.mockImplementation(async () => {
      startedAt(Date.now());
      return responses[startedAt.mock.calls.length - 1];
    });

    const pending = makeClient().searchArtist("Sting");
    await vi.advanceTimersByTimeAsync(1100);
    const result = await pending;

    expect(result).toStrictEqual({
      ok: true,
      value: [{ mbid: "mbid-sting", name: "Sting", score: 100 }],
    });
    expect(startedAt.mock.calls.map(([time]) => time)).toStrictEqual([0, 1100]);
  });

  it("honors retry-after while preserving the minimum MusicBrainz interval", async () => {
    const startedAt = startClock();
    const responses = [
      {
        status: 503,
        headers: { get: (): string => "2" },
        text: async (): Promise<string> => JSON.stringify({ error: "busy" }),
      },
      jsonResponse({ artists: [] }),
    ];
    fetchMock.mockImplementation(async (): Promise<unknown> => {
      startedAt(Date.now());
      return responses[startedAt.mock.calls.length - 1];
    });

    const pending = makeClient().searchArtist("Sting");
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await pending;

    expect(startedAt.mock.calls.map(([time]) => time)).toEqual([0, 2000]);
  });

  it("gives up after the first response when retry-after exceeds the 6 s budget", async () => {
    startClock();
    fetchMock.mockResolvedValue({
      status: 429,
      headers: { get: (): string => "7" },
      text: async (): Promise<string> => JSON.stringify({ error: "slow down" }),
    });

    const pending = makeClient().searchArtist("Sting");
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;

    expect(!result.ok && result.error.type).toBe("RateLimitError");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns RateLimitError after exhausting three retries", async () => {
    startClock();
    fetchMock.mockImplementation(async () => busy());

    const pending = makeClient().searchArtist("Sting");
    await vi.advanceTimersByTimeAsync(5000);
    const result = await pending;

    expect(!result.ok && result.error.type).toBe("RateLimitError");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("does not retry other error statuses", async () => {
    startClock();
    fetchMock.mockResolvedValue(textResponse("oops", 500));

    const pending = makeClient().searchArtist("Sting");
    await vi.advanceTimersByTimeAsync(5000);
    const result = await pending;

    expect(!result.ok && result.error.type).toBe("ApiError");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry a timeout", async () => {
    startClock();
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const pending = makeClient().searchArtist("Sting");
    await vi.advanceTimersByTimeAsync(5000);
    const result = await pending;

    expect(!result.ok && result.error.type).toBe("TimeoutError");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
