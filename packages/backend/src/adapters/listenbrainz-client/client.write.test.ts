import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Result } from "@signalform/shared";
import { createListenBrainzClient } from "./client.js";
import type { ListenBrainzError } from "./types.js";

const fetchMock = vi.fn();

const TOKEN = "3f1e9c2a-secret-token-77";
const RECORDING_MBID = "bbbbbbbb-0000-4000-8000-000000000042";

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

type RequestInitLike = {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
};

const requestUrl = (): URL => new URL(String(fetchMock.mock.calls[0]?.[0]));

const requestInit = (): RequestInitLike => {
  const init: unknown = fetchMock.mock.calls[0]?.[1];
  return typeof init === "object" && init !== null ? init : {};
};

const requestBody = (): unknown => JSON.parse(requestInit().body ?? "null");

const makeClient = (): ReturnType<typeof createListenBrainzClient> =>
  createListenBrainzClient({ timeout: 5000 });

type Call = (
  client: ReturnType<typeof createListenBrainzClient>,
) => Promise<Result<unknown, ListenBrainzError>>;

const lookup: Call = (c) =>
  c.lookupRecordingMbid(TOKEN, "Sade", "Smooth Operator");
const submit: Call = (c) =>
  c.submitListen(TOKEN, {
    listenType: "single",
    listenedAt: 1765630000,
    artist: "Sade",
    track: "Smooth Operator",
  });
const feedback: Call = (c) =>
  c.submitRecordingFeedback(TOKEN, RECORDING_MBID, 1);

const tokenCalls: readonly (readonly [string, Call])[] = [
  ["lookupRecordingMbid", lookup],
  ["submitListen", submit],
  ["submitRecordingFeedback", feedback],
];

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createListenBrainzClient - lookupRecordingMbid", () => {
  it("returns the recording mbid and sends the token and lookup params", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        artist_credit_name: "Sade",
        recording_name: "Smooth Operator",
        recording_mbid: RECORDING_MBID.toUpperCase(),
        release_mbid: "cccccccc-0000-4000-8000-000000000001",
      }),
    );

    const result = await makeClient().lookupRecordingMbid(
      TOKEN,
      " Sade ",
      " Smooth Operator ",
    );

    expect(result).toStrictEqual({ ok: true, value: RECORDING_MBID });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://api.listenbrainz.org/1/metadata/lookup/",
    );
    expect(url.searchParams.get("artist_name")).toBe("Sade");
    expect(url.searchParams.get("recording_name")).toBe("Smooth Operator");
    expect(requestInit().headers).toStrictEqual({
      Authorization: `Token ${TOKEN}`,
    });
  });

  it("maps an empty object miss to ok(undefined)", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    const result = await lookup(makeClient());

    expect(result).toStrictEqual({ ok: true, value: undefined });
  });

  it("returns ok(undefined) for blank artist or track without a request", async () => {
    const client = makeClient();

    const results = await Promise.all([
      client.lookupRecordingMbid(TOKEN, " ", "Track"),
      client.lookupRecordingMbid(TOKEN, "Artist", ""),
    ]);

    expect(results).toStrictEqual([
      { ok: true, value: undefined },
      { ok: true, value: undefined },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps a non-object body to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse([RECORDING_MBID]));

    const result = await lookup(makeClient());

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});

describe("createListenBrainzClient - submitListen", () => {
  it("posts a single listen with timestamp, album, duration and client info", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ status: "ok" }));

    const result = await makeClient().submitListen(TOKEN, {
      listenType: "single",
      listenedAt: 1765630000,
      artist: "Sade",
      track: "Smooth Operator",
      album: "Diamond Life",
      durationMs: 298000,
    });

    expect(result).toStrictEqual({ ok: true, value: undefined });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://api.listenbrainz.org/1/submit-listens",
    );
    expect(requestInit().method).toBe("POST");
    expect(requestInit().headers).toStrictEqual({
      Authorization: `Token ${TOKEN}`,
      "Content-Type": "application/json",
    });
    expect(requestBody()).toStrictEqual({
      listen_type: "single",
      payload: [
        {
          listened_at: 1765630000,
          track_metadata: {
            artist_name: "Sade",
            track_name: "Smooth Operator",
            release_name: "Diamond Life",
            additional_info: {
              duration_ms: 298000,
              submission_client: "Signalform",
              media_player: "Signalform",
            },
          },
        },
      ],
    });
  });

  it("posts playing_now without listened_at and without optional fields", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ status: "ok" }));

    const result = await makeClient().submitListen(TOKEN, {
      listenType: "playing_now",
      artist: "Sade",
      track: "Cherish the Day",
    });

    expect(result).toStrictEqual({ ok: true, value: undefined });
    expect(requestBody()).toStrictEqual({
      listen_type: "playing_now",
      payload: [
        {
          track_metadata: {
            artist_name: "Sade",
            track_name: "Cherish the Day",
            additional_info: {
              submission_client: "Signalform",
              media_player: "Signalform",
            },
          },
        },
      ],
    });
  });

  it("maps a response without status ok to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ status: "error" }));

    const result = await submit(makeClient());

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});

describe("createListenBrainzClient - submitRecordingFeedback", () => {
  it.each([1, 0] as const)(
    "posts score %d for the lower-cased mbid",
    async (score) => {
      fetchMock.mockResolvedValue(jsonResponse({ status: "ok" }));

      const result = await makeClient().submitRecordingFeedback(
        TOKEN,
        RECORDING_MBID.toUpperCase(),
        score,
      );

      expect(result).toStrictEqual({ ok: true, value: undefined });
      expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
        "https://api.listenbrainz.org/1/feedback/recording-feedback",
      );
      expect(requestInit().method).toBe("POST");
      expect(requestInit().headers).toStrictEqual({
        Authorization: `Token ${TOKEN}`,
        "Content-Type": "application/json",
      });
      expect(requestBody()).toStrictEqual({
        recording_mbid: RECORDING_MBID,
        score,
      });
    },
  );

  it("rejects an invalid mbid without a request", async () => {
    const result = await makeClient().submitRecordingFeedback(
      TOKEN,
      "not-a-uuid",
      1,
    );

    expect(!result.ok && result.error.type).toBe("NotFoundError");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("createListenBrainzClient - token method errors", () => {
  it.each(tokenCalls)("%s maps 401 to ApiError", async (_name, call) => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { code: 401, error: "You need to provide an Authorization header." },
        401,
      ),
    );

    const result = await call(makeClient());

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 401,
        message: "ListenBrainz responded with status 401",
      },
    });
  });

  it.each(tokenCalls)("%s maps 404 to ApiError", async (_name, call) => {
    fetchMock.mockResolvedValue(textResponse("", 404));

    const result = await call(makeClient());

    expect(!result.ok && result.error).toMatchObject({
      type: "ApiError",
      code: 404,
    });
  });

  it.each(tokenCalls)(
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

  it.each(tokenCalls)(
    "%s maps malformed JSON to ParseError",
    async (_name, call) => {
      fetchMock.mockResolvedValue(textResponse("{"));

      const result = await call(makeClient());

      expect(!result.ok && result.error.type).toBe("ParseError");
    },
  );

  it.each(tokenCalls)(
    "%s maps an empty body to ParseError",
    async (_name, call) => {
      fetchMock.mockResolvedValue(textResponse(""));

      const result = await call(makeClient());

      expect(!result.ok && result.error.type).toBe("ParseError");
    },
  );

  it("rejects a blank token without a request", async () => {
    const client = makeClient();

    const results = await Promise.all([
      client.lookupRecordingMbid(" ", "Sade", "Smooth Operator"),
      client.submitListen("", {
        listenType: "playing_now",
        artist: "Sade",
        track: "Smooth Operator",
      }),
      client.submitRecordingFeedback("  ", RECORDING_MBID, 1),
    ]);

    expect(results.map((result) => !result.ok && result.error)).toStrictEqual([
      { type: "ApiError", code: 401, message: "ListenBrainz token missing" },
      { type: "ApiError", code: 401, message: "ListenBrainz token missing" },
      { type: "ApiError", code: 401, message: "ListenBrainz token missing" },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(tokenCalls)(
    "%s never leaks the token into an error message",
    async (_name, call) => {
      fetchMock.mockRejectedValue(
        new TypeError(`request failed with header Token ${TOKEN}`),
      );

      const result = await call(makeClient());

      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.type).toBe("NetworkError");
      expect(JSON.stringify(result)).not.toContain(TOKEN);
      expect(!result.ok && result.error.message).toBe(
        "request failed with header Token [redacted]",
      );
    },
  );

  it("never leaks the token into a ParseError body excerpt", async () => {
    fetchMock.mockResolvedValue(textResponse(`{"echo":"${TOKEN}"`));

    const result = await lookup(makeClient());

    expect(!result.ok && result.error.type).toBe("ParseError");
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });
});
