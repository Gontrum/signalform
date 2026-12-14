import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Result } from "@signalform/shared";
import { createListenBrainzClient } from "./client.js";
import type { ListenBrainzConfig, ListenBrainzError } from "./types.js";

const fetchMock = vi.fn();

const ARTIST_MBID = "aaaaaaaa-0000-4000-8000-000000000001";

const jsonResponse = (
  body: unknown,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status: 200,
  text: async () => JSON.stringify(body),
});

const sentHeaders = (callIndex = 0): unknown => {
  const init: unknown = fetchMock.mock.calls[callIndex]?.[1];
  return typeof init === "object" && init !== null && "headers" in init
    ? init.headers
    : undefined;
};

const sentUrl = (callIndex = 0): string =>
  String(fetchMock.mock.calls[callIndex]?.[0]);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Client = ReturnType<typeof createListenBrainzClient>;
type Read = (client: Client) => Promise<Result<unknown, ListenBrainzError>>;

const userRead: Read = (c) => c.getUserListens("rob", 10);
const popularityRead: Read = (c) => c.getTopRecordingsForArtist(ARTIST_MBID);
const metadataRead: Read = (c) => c.getRecordingMetadata([ARTIST_MBID]);
const labsRead: Read = (c) => c.getSimilarArtists(ARTIST_MBID);

const reads: readonly (readonly [string, string, unknown, Read])[] = [
  [
    "user read",
    "https://api.listenbrainz.org/1/user/rob/listens",
    { payload: { listens: [] } },
    userRead,
  ],
  [
    "popularity read",
    `https://api.listenbrainz.org/1/popularity/top-recordings-for-artist/${ARTIST_MBID}`,
    [],
    popularityRead,
  ],
  [
    "metadata read",
    "https://api.listenbrainz.org/1/metadata/recording/",
    {},
    metadataRead,
  ],
  [
    "labs read",
    "https://labs.api.listenbrainz.org/similar-artists/json",
    [],
    labsRead,
  ],
];

const makeClient = (getToken?: ListenBrainzConfig["getToken"]): Client =>
  createListenBrainzClient({
    timeout: 5000,
    ...(getToken !== undefined ? { getToken } : {}),
  });

describe("createListenBrainzClient - read authentication", () => {
  it.each(reads)(
    "sends the configured token on a %s",
    async (_label, urlPrefix, body, read) => {
      fetchMock.mockResolvedValue(jsonResponse(body));

      const result = await read(makeClient(() => "  lb-token  "));

      expect(result.ok).toBe(true);
      expect(sentUrl().startsWith(urlPrefix)).toBe(true);
      expect(sentHeaders()).toEqual({ Authorization: "Token lb-token" });
    },
  );

  it.each([
    ["missing", undefined],
    ["returning undefined", (): string | undefined => undefined],
    ["returning a blank token", (): string | undefined => "   "],
  ] as const)(
    "stays anonymous when the getter is %s",
    async (_label, getToken) => {
      fetchMock.mockImplementation(async (url: string) =>
        jsonResponse(
          url.includes("/user/") ? { payload: { listens: [] } } : [],
        ),
      );
      const client = makeClient(getToken);

      await client.getUserListens("rob", 10);
      await client.getTopRecordingsForArtist(ARTIST_MBID);
      await client.getSimilarArtists(ARTIST_MBID);

      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(sentHeaders(0)).toBeUndefined();
      expect(sentHeaders(1)).toBeUndefined();
      expect(sentHeaders(2)).toBeUndefined();
    },
  );

  it("re-reads the token on every request", async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));
    const tokens: readonly (string | undefined)[] = [
      "first",
      undefined,
      "second",
    ];
    const getToken = vi.fn<() => string | undefined>();
    tokens.forEach((token) => getToken.mockReturnValueOnce(token));
    const client = makeClient(getToken);

    await client.getTopRecordingsForArtist(ARTIST_MBID);
    await client.getTopRecordingsForArtist(ARTIST_MBID);
    await client.getTopRecordingsForArtist(ARTIST_MBID);

    expect(getToken).toHaveBeenCalledTimes(3);
    expect(sentHeaders(0)).toEqual({ Authorization: "Token first" });
    expect(sentHeaders(1)).toBeUndefined();
    expect(sentHeaders(2)).toEqual({ Authorization: "Token second" });
  });
});
