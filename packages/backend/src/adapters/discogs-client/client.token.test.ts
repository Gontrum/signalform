import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { TagDescriptor } from "@signalform/shared";
import { createDiscogsClient } from "./client.js";
import type { DiscogsClient } from "./types.js";

const fetchMock = vi.fn();

const TEXT_TAG: TagDescriptor = {
  id: "qsound",
  label: "QSound",
  mode: "text",
  term: "qsound",
};

const okResponse = (
  body: unknown,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status: 200,
  text: async () => JSON.stringify(body),
});

const callEachMethod = (
  client: DiscogsClient,
): readonly Promise<{ readonly ok: boolean; readonly error?: unknown }>[] => [
  client.searchReleases({ tag: TEXT_TAG }),
  client.getArtistProfile(3840),
  client.getMaster(21491),
  client.searchArtists("Radiohead"),
  client.searchMasters("Radiohead", "OK Computer"),
];

describe("createDiscogsClient token handling", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["no token", undefined],
    ["an empty token", ""],
    ["a blank token", "   "],
    ["a getter returning undefined", (): undefined => undefined],
    ["a getter returning a blank token", (): string => " "],
  ])(
    "returns NotConfigured from every method without fetching for %s",
    async (_label, token) => {
      const client = createDiscogsClient(token);

      const results = await Promise.all(callEachMethod(client));

      expect(results).toHaveLength(5);
      results.forEach((result) => {
        expect(result.ok).toBe(false);
        expect(result.error).toStrictEqual({
          type: "NotConfigured",
          message: "Discogs token is not configured",
        });
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("re-reads the token getter on every call so a later token is used", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(okResponse({ name: "Radiohead" }));
    const tokens: readonly (string | undefined)[] = [undefined, "late-token"];
    const getToken = vi.fn(() => tokens[getToken.mock.calls.length - 1]);
    const client = createDiscogsClient(getToken);

    const first = await client.getArtistProfile(3840);
    const second = await client.getArtistProfile(3840);

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(true);
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: "Discogs token=late-token",
    });
  });

  it("sends the Authorization and User-Agent headers for each new method", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async (url: unknown) =>
      String(url).includes("/database/search")
        ? okResponse({ pagination: { pages: 1, items: 0 }, results: [] })
        : okResponse({ name: "Radiohead", title: "OK Computer" }),
    );
    const client = createDiscogsClient(() => "secret");

    const pending = Promise.all(callEachMethod(client));
    await vi.advanceTimersByTimeAsync(10_000);
    await pending;

    expect(fetchMock).toHaveBeenCalledTimes(5);
    fetchMock.mock.calls.forEach((call) => {
      expect(call[1]?.headers).toStrictEqual({
        "User-Agent": "Signalform/1.0",
        Authorization: "Discogs token=secret",
      });
    });
  });

  it("spaces requests across methods by at least 1100ms", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(okResponse({ name: "Radiohead" }));
    const client = createDiscogsClient("secret");

    const first = client.getArtistProfile(1);
    const second = client.getArtistProfile(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1099);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([first, second]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
