import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createListenBrainzClient } from "./client.js";

const fetchMock = vi.fn();
const ARTIST_MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";

const jsonResponse = (
  body: unknown,
  status = 200,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status,
  text: async () => JSON.stringify(body),
});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach((): void => {
  vi.unstubAllGlobals();
});

describe("ListenBrainz artist metadata", () => {
  it("parses name, Wikidata relation and artist tags from the list response", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          artist_mbid: ARTIST_MBID,
          name: "Radiohead",
          rels: { wikidata: "https://www.wikidata.org/wiki/Q44190" },
          tag: {
            artist: [
              { tag: "rock", count: 4 },
              { tag: "art rock", count: 9 },
              { tag: "rock", count: 4 },
              { tag: "", count: 2 },
            ],
          },
        },
      ]),
    );

    const result = await createListenBrainzClient({
      timeout: 5000,
    }).getArtistMetadata(ARTIST_MBID);

    expect(result).toEqual({
      ok: true,
      value: {
        name: "Radiohead",
        wikidataId: "Q44190",
        tags: ["rock", "art rock"],
      },
    });
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe("/1/metadata/artist/");
    expect(url.searchParams.get("artist_mbids")).toBe(ARTIST_MBID);
    expect(url.search).toContain("inc=artist+tag");
  });

  it("returns metadata without a Wikidata id when no valid relation exists", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          name: "Artist",
          rels: { wikidata: "https://wikidata.org/wiki/Qbad" },
        },
      ]),
    );

    const result = await createListenBrainzClient({
      timeout: 5000,
    }).getArtistMetadata(ARTIST_MBID);

    expect(result).toEqual({ ok: true, value: { name: "Artist", tags: [] } });
  });

  it("rejects malformed ids without making a request", async () => {
    const result = await createListenBrainzClient({
      timeout: 5000,
    }).getArtistMetadata("not-an-mbid");

    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an unexpected response shape", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ payload: [] }));

    const result = await createListenBrainzClient({
      timeout: 5000,
    }).getArtistMetadata(ARTIST_MBID);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});
