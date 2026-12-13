import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createListenBrainzClient } from "./client.js";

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

const makeClient = (): ReturnType<typeof createListenBrainzClient> =>
  createListenBrainzClient({ timeout: 5000 });

const mbid = (n: number): string =>
  `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;

const metadataEntry = (
  name: string,
  artist: string,
  length?: number,
): unknown => ({
  artist: { name: artist, artist_credit_id: 1 },
  recording: { name, ...(length !== undefined ? { length } : {}) },
});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createListenBrainzClient - getTagRadioRecordings", () => {
  it("returns recording MBIDs and sends the tag radio params", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          percent: 96.2,
          recording_mbid: mbid(2),
          source: "artist",
          tag_count: 5,
        },
        { percent: 80, recording_mbid: mbid(1), source: "recording" },
      ]),
    );

    const result = await makeClient().getTagRadioRecordings(" trip hop ", 30);

    expect(result).toStrictEqual({ ok: true, value: [mbid(2), mbid(1)] });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://api.listenbrainz.org/1/lb-radio/tags",
    );
    expect(url.searchParams.get("tag")).toBe("trip hop");
    expect(url.searchParams.get("operator")).toBe("OR");
    expect(url.searchParams.get("pop_begin")).toBe("0");
    expect(url.searchParams.get("pop_end")).toBe("100");
    expect(url.searchParams.get("count")).toBe("30");
  });

  it("skips entries with a missing or invalid recording MBID", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        { percent: 1 },
        { recording_mbid: "not-a-uuid" },
        { recording_mbid: 42 },
        "junk",
        { recording_mbid: mbid(7) },
      ]),
    );

    const result = await makeClient().getTagRadioRecordings("rock", 10);

    expect(result).toStrictEqual({ ok: true, value: [mbid(7)] });
  });

  it("lower-cases recording MBIDs to match the metadata keys", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([{ recording_mbid: mbid(3).toUpperCase() }]),
    );

    const result = await makeClient().getTagRadioRecordings("rock", 10);

    expect(result).toStrictEqual({ ok: true, value: [mbid(3)] });
  });

  it("URL-encodes special characters in the tag", async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));

    await makeClient().getTagRadioRecordings("drum & bass/r&b?x=1#", 10);

    const raw = String(fetchMock.mock.calls[0]?.[0]);
    expect(raw).toContain("tag=drum+%26+bass%2Fr%26b%3Fx%3D1%23&");
    expect(requestUrl().searchParams.get("tag")).toBe("drum & bass/r&b?x=1#");
    expect(requestUrl().searchParams.get("operator")).toBe("OR");
  });

  it.each(["", "   ", "x".repeat(101)])(
    "rejects tag %j without a request",
    async (tag) => {
      const result = await makeClient().getTagRadioRecordings(tag, 10);

      expect(!result.ok && result.error.type).toBe("NotFoundError");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("accepts a tag of exactly 100 characters", async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));

    const result = await makeClient().getTagRadioRecordings("x".repeat(100), 1);

    expect(result).toStrictEqual({ ok: true, value: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps a non-2xx status to ApiError", async () => {
    fetchMock.mockResolvedValue(textResponse("<html>", 400));

    const result = await makeClient().getTagRadioRecordings("rock", 10);

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 400,
        message: "ListenBrainz responded with status 400",
      },
    });
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getTagRadioRecordings("rock", 10);

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });

  it("maps a non-array body to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ recordings: [] }));

    const result = await makeClient().getTagRadioRecordings("rock", 10);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});

describe("createListenBrainzClient - getRecordingMetadata", () => {
  it("maps name, artist and optional length keyed by MBID", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        [mbid(1)]: metadataEntry("Wildcat", "The New Law", 172898),
        [mbid(2)]: metadataEntry("Teardrop", "Massive Attack"),
      }),
    );

    const result = await makeClient().getRecordingMetadata([mbid(1), mbid(2)]);

    expect(result.ok && [...result.value.entries()]).toStrictEqual([
      [mbid(1), { name: "Wildcat", artist: "The New Law", lengthMs: 172898 }],
      [mbid(2), { name: "Teardrop", artist: "Massive Attack" }],
    ]);
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://api.listenbrainz.org/1/metadata/recording/",
    );
    expect(url.searchParams.get("recording_mbids")).toBe(
      `${mbid(1)},${mbid(2)}`,
    );
    expect(url.searchParams.get("inc")).toBe("artist");
  });

  it("skips entries missing a recording or artist name", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        [mbid(1)]: { recording: { name: "No artist" } },
        [mbid(2)]: { artist: { name: "No recording" } },
        [mbid(3)]: { artist: { name: "A" }, recording: { name: "" } },
        [mbid(4)]: "junk",
        "not-a-uuid": metadataEntry("Bad key", "A"),
        [mbid(5)]: metadataEntry("Kept", "B", Number.NaN),
      }),
    );

    const result = await makeClient().getRecordingMetadata([mbid(1)]);

    expect(result.ok && [...result.value.entries()]).toStrictEqual([
      [mbid(5), { name: "Kept", artist: "B" }],
    ]);
  });

  it("drops invalid MBIDs and lower-cases valid ones before requesting", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await makeClient().getRecordingMetadata([
      "nope",
      mbid(1).toUpperCase(),
      `${mbid(2)},${mbid(3)}`,
      mbid(1),
    ]);

    expect(requestUrl().searchParams.get("recording_mbids")).toBe(mbid(1));
  });

  it("returns an empty map without a request when no MBID is valid", async () => {
    const results = await Promise.all([
      makeClient().getRecordingMetadata([]),
      makeClient().getRecordingMetadata(["", "x"]),
    ]);

    expect(results.map((r) => r.ok && r.value.size)).toStrictEqual([0, 0]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chunks 120 MBIDs into 3 sequential requests and merges the maps", async () => {
    const mbids = Array.from({ length: 120 }, (_, i) => mbid(i + 1));
    const callsSeenOnSettle = vi.fn<(count: number) => void>();
    fetchMock.mockImplementation(async (input: unknown) => {
      const requested = (
        new URL(String(input)).searchParams.get("recording_mbids") ?? ""
      ).split(",");
      await Promise.resolve();
      callsSeenOnSettle(fetchMock.mock.calls.length);
      return jsonResponse(
        Object.fromEntries(
          requested.map((id) => [id, metadataEntry(`T ${id}`, "A")]),
        ),
      );
    });

    const result = await makeClient().getRecordingMetadata(mbids);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      [0, 1, 2].map(
        (i) =>
          requestUrl(i).searchParams.get("recording_mbids")?.split(",").length,
      ),
    ).toStrictEqual([50, 50, 20]);
    expect(requestUrl(2).searchParams.get("recording_mbids")).toContain(
      mbid(120),
    );
    expect(callsSeenOnSettle.mock.calls.map(([count]) => count)).toStrictEqual([
      1, 2, 3,
    ]);
    expect(result.ok && result.value.size).toBe(120);
    expect(result.ok && result.value.get(mbid(120))).toStrictEqual({
      name: `T ${mbid(120)}`,
      artist: "A",
    });
  });

  it("fails the whole lookup and stops when a batch fails", async () => {
    const mbids = Array.from({ length: 120 }, (_, i) => mbid(i + 1));
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(textResponse("", 429));

    const result = await makeClient().getRecordingMetadata(mbids);

    expect(!result.ok && result.error.type).toBe("RateLimitError");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getRecordingMetadata([mbid(1)]);

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });

  it.each([
    ["malformed JSON", textResponse("{")],
    ["an array body", jsonResponse([])],
  ])("maps %s to ParseError", async (_label, response) => {
    fetchMock.mockResolvedValue(response);

    const result = await makeClient().getRecordingMetadata([mbid(1)]);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});
