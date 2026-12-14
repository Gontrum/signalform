import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createDiscogsClient } from "./client.js";
import type { DiscogsClient } from "./types.js";

const fetchMock = vi.fn();
const TEST_TOKEN = "test-discogs-token";

const makeResponse = (
  status: number,
  body: unknown,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status,
  text: async () => JSON.stringify(body),
});

const requestUrl = (index: number): URL =>
  new URL(String(fetchMock.mock.calls[index]?.[0]));

const createClient = (): DiscogsClient => createDiscogsClient(TEST_TOKEN);

type Outcome = { readonly ok: boolean; readonly error?: unknown };

type ErrorCase = readonly [string, (client: DiscogsClient) => Promise<Outcome>];

const METHODS: readonly ErrorCase[] = [
  [
    "getArtistProfile",
    (client): Promise<Outcome> => client.getArtistProfile(3840),
  ],
  ["getMaster", (client): Promise<Outcome> => client.getMaster(21491)],
  [
    "searchArtists",
    (client): Promise<Outcome> => client.searchArtists("Radiohead"),
  ],
  [
    "searchMasters",
    (client): Promise<Outcome> =>
      client.searchMasters("Radiohead", "OK Computer"),
  ],
];

describe("createDiscogsClient artist and master lookups", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("getArtistProfile", () => {
    it("requests /artists/{id} and returns name and raw profile", async () => {
      fetchMock.mockResolvedValue(
        makeResponse(200, {
          id: 3840,
          name: "Radiohead",
          profile: "English rock band from [a=Abingdon]",
        }),
      );

      const result = await createClient().getArtistProfile(3840);

      expect(requestUrl(0).toString()).toBe(
        "https://api.discogs.com/artists/3840",
      );
      expect(result).toStrictEqual({
        ok: true,
        value: {
          name: "Radiohead",
          profile: "English rock band from [a=Abingdon]",
        },
      });
    });

    it.each([
      ["missing", {}],
      ["empty", { profile: "" }],
      ["whitespace only", { profile: "  \n" }],
      ["not a string", { profile: 42 }],
    ])("omits profile when it is %s", async (_label, extra) => {
      fetchMock.mockResolvedValue(
        makeResponse(200, { name: "Radiohead", ...extra }),
      );

      const result = await createClient().getArtistProfile(3840);

      expect(result).toStrictEqual({ ok: true, value: { name: "Radiohead" } });
    });

    it("returns ParseError when the name is missing", async () => {
      fetchMock.mockResolvedValue(makeResponse(200, { profile: "x" }));

      const result = await createClient().getArtistProfile(3840);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.type).toBe("ParseError");
      }
    });
  });

  describe("getMaster", () => {
    it("requests /masters/{id} and returns title, notes, genres and styles", async () => {
      fetchMock.mockResolvedValue(
        makeResponse(200, {
          id: 21491,
          title: "OK Computer",
          notes: "Third studio album.",
          genres: ["Electronic", "Rock"],
          styles: ["Alternative Rock", "Art Rock"],
        }),
      );

      const result = await createClient().getMaster(21491);

      expect(requestUrl(0).toString()).toBe(
        "https://api.discogs.com/masters/21491",
      );
      expect(result).toStrictEqual({
        ok: true,
        value: {
          title: "OK Computer",
          notes: "Third studio album.",
          genres: ["Electronic", "Rock"],
          styles: ["Alternative Rock", "Art Rock"],
        },
      });
    });

    it("omits notes and returns empty genres and styles when they are missing", async () => {
      fetchMock.mockResolvedValue(makeResponse(200, { title: "OK Computer" }));

      const result = await createClient().getMaster(21491);

      expect(result).toStrictEqual({
        ok: true,
        value: { title: "OK Computer", genres: [], styles: [] },
      });
    });

    it("keeps only string entries of genres and styles", async () => {
      fetchMock.mockResolvedValue(
        makeResponse(200, {
          title: "OK Computer",
          notes: "",
          genres: [],
          styles: ["Art Rock", 7, null],
        }),
      );

      const result = await createClient().getMaster(21491);

      expect(result).toStrictEqual({
        ok: true,
        value: { title: "OK Computer", genres: [], styles: ["Art Rock"] },
      });
    });

    it("returns ParseError when the title is missing", async () => {
      fetchMock.mockResolvedValue(makeResponse(200, { genres: ["Rock"] }));

      const result = await createClient().getMaster(21491);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.type).toBe("ParseError");
      }
    });
  });

  describe("searchArtists", () => {
    it("searches type=artist by name and maps title to name", async () => {
      fetchMock.mockResolvedValue(
        makeResponse(200, {
          results: [
            { id: 104129, title: "Radioheads", type: "artist" },
            { id: 3840, title: "Radiohead", type: "artist" },
          ],
        }),
      );

      const result = await createClient().searchArtists("  Radiohead ");

      const url = requestUrl(0);
      expect(url.origin + url.pathname).toBe(
        "https://api.discogs.com/database/search",
      );
      expect(url.searchParams.get("type")).toBe("artist");
      expect(url.searchParams.get("q")).toBe("Radiohead");
      expect(result).toStrictEqual({
        ok: true,
        value: [
          { id: 104129, name: "Radioheads" },
          { id: 3840, name: "Radiohead" },
        ],
      });
    });

    it("skips entries without numeric id or title and tolerates missing results", async () => {
      fetchMock
        .mockResolvedValueOnce(
          makeResponse(200, {
            results: [
              { id: "3840", title: "Radiohead" },
              { id: 5, title: "" },
              { id: 6 },
              "junk",
              { id: 3840, title: "Radiohead" },
            ],
          }),
        )
        .mockResolvedValueOnce(makeResponse(200, {}));
      vi.useFakeTimers();
      const client = createClient();

      const first = await client.searchArtists("Radiohead");
      const pendingSecond = client.searchArtists("Radiohead");
      await vi.advanceTimersByTimeAsync(1100);
      const second = await pendingSecond;
      vi.useRealTimers();

      expect(first).toStrictEqual({
        ok: true,
        value: [{ id: 3840, name: "Radiohead" }],
      });
      expect(second).toStrictEqual({ ok: true, value: [] });
    });
  });

  describe("searchMasters", () => {
    it("searches type=master by artist and release title", async () => {
      fetchMock.mockResolvedValue(
        makeResponse(200, {
          results: [
            { id: 21491, title: "Radiohead - OK Computer" },
            { id: 1220000, title: "Radiohead - OK Computer OKNOTOK" },
          ],
        }),
      );

      const result = await createClient().searchMasters(
        "Radiohead",
        "OK  Computer",
      );

      const url = requestUrl(0);
      expect(url.searchParams.get("type")).toBe("master");
      expect(url.searchParams.get("artist")).toBe("Radiohead");
      expect(url.searchParams.get("release_title")).toBe("OK Computer");
      expect(result).toStrictEqual({
        ok: true,
        value: [
          { id: 21491, title: "Radiohead - OK Computer" },
          { id: 1220000, title: "Radiohead - OK Computer OKNOTOK" },
        ],
      });
    });
  });

  describe.each(METHODS)("%s errors", (_name, call) => {
    it.each([401, 404, 500, 503])(
      "returns HttpError with status %i",
      async (status) => {
        fetchMock.mockResolvedValue(makeResponse(status, { message: "x" }));

        const result = await call(createClient());

        expect(result).toStrictEqual({
          ok: false,
          error: {
            type: "HttpError",
            status,
            message: `Discogs responded with status ${status}`,
          },
        });
      },
    );

    it("returns NetworkError when fetch rejects", async () => {
      fetchMock.mockRejectedValue(new Error("ECONNRESET"));

      const result = await call(createClient());

      expect(result).toStrictEqual({
        ok: false,
        error: { type: "NetworkError", message: "ECONNRESET" },
      });
    });

    it("returns TimeoutError when the request times out", async () => {
      fetchMock.mockRejectedValue(
        new DOMException("timed out", "TimeoutError"),
      );

      const result = await call(createClient());

      expect(result.ok).toBe(false);
      expect(result.error).toMatchObject({ type: "TimeoutError" });
    });

    it("returns ParseError for invalid JSON", async () => {
      fetchMock.mockResolvedValue({
        status: 200,
        text: async () => "<html>not json",
      });

      const result = await call(createClient());

      expect(result.ok).toBe(false);
      expect(result.error).toMatchObject({ type: "ParseError" });
    });
  });
});
