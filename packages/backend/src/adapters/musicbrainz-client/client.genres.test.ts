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

const requestUrl = (): URL => new URL(String(fetchMock.mock.calls[0]?.[0]));

const makeClient = (): ReturnType<typeof createMusicBrainzClient> =>
  createMusicBrainzClient({ timeout: 5000 });

const USER_AGENT = "Signalform ( https://github.com/Gontrum/signalform )";

const busy = (): ReturnType<typeof textResponse> =>
  textResponse(
    JSON.stringify({
      error:
        "The MusicBrainz web server is currently busy. Please try again later.",
    }),
    503,
  );

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createMusicBrainzClient - getGenreNames", () => {
  it("parses one genre per line and requests the text genre list", async () => {
    fetchMock.mockResolvedValue(textResponse("acid jazz\ntrip hop\nzouk\n"));

    const result = await makeClient().getGenreNames();

    expect(result).toStrictEqual({
      ok: true,
      value: ["acid jazz", "trip hop", "zouk"],
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://musicbrainz.org/ws/2/genre/all",
    );
    expect(url.searchParams.get("fmt")).toBe("txt");
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      "User-Agent": USER_AGENT,
    });
  });

  it("trims lines, drops blank lines, handles CRLF and dedupes", async () => {
    fetchMock.mockResolvedValue(
      textResponse("zouk\r\n\r\n  trip hop  \r\n\n   \nzouk\nacid jazz\r\n"),
    );

    const result = await makeClient().getGenreNames();

    expect(result).toStrictEqual({
      ok: true,
      value: ["zouk", "trip hop", "acid jazz"],
    });
  });

  it.each([
    ["an empty body", ""],
    ["a body of blank lines", "\n  \r\n\n"],
    ["an HTML page", "<!doctype html><title>Oops</title>"],
    ["a JSON object", '{"genres":[]}'],
  ])("maps %s with status 200 to ParseError", async (_label, body) => {
    fetchMock.mockResolvedValue(textResponse(body));

    const result = await makeClient().getGenreNames();

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps a failure while reading the body to NetworkError", async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      text: async () => Promise.reject(new Error("socket hang up")),
    });

    const result = await makeClient().getGenreNames();

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "NetworkError", message: "socket hang up" },
    });
  });

  it("maps a non-2xx status to ApiError", async () => {
    fetchMock.mockResolvedValue(textResponse("nope", 404));

    const result = await makeClient().getGenreNames();

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 404,
        message: "MusicBrainz responded with status 404",
      },
    });
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getGenreNames();

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });
});

describe("createMusicBrainzClient - getGenreNames retry on 503", () => {
  it("retries once through the throttle and returns the parsed list", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const startedAt = vi.fn<(time: number) => void>();
    const responses = [busy(), textResponse("rock\npop\n")];
    fetchMock.mockImplementation(async () => {
      startedAt(Date.now());
      return responses[startedAt.mock.calls.length - 1];
    });

    const pending = makeClient().getGenreNames();
    await vi.advanceTimersByTimeAsync(1100);
    const result = await pending;

    expect(result).toStrictEqual({ ok: true, value: ["rock", "pop"] });
    expect(startedAt.mock.calls.map(([time]) => time)).toStrictEqual([0, 1100]);
  });

  it("returns RateLimitError after exhausting retries for a JSON busy body", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    fetchMock.mockImplementation(async () => busy());

    const pending = makeClient().getGenreNames();
    await vi.advanceTimersByTimeAsync(5000);
    const result = await pending;

    expect(result).toStrictEqual({
      ok: false,
      error: { type: "RateLimitError", message: "MusicBrainz server is busy" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
