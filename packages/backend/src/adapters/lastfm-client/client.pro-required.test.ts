import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createLastFmClient } from "./client.js";
import type { LastFmClient } from "./types.js";

const fetchMock = vi.fn();

const createClient = (): LastFmClient =>
  createLastFmClient({
    apiKey: "testkey",
    timeout: 5000,
    baseUrl: "https://ws.audioscrobbler.com/2.0/",
    language: "en",
  });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createLastFmClient - Pro Required (error 33)", () => {
  it("maps body error 33 on a read call to ProRequiredError with code and message", async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      text: async () => JSON.stringify({ error: 33, message: "Pro Required" }),
    });

    const result = await createClient().getSimilarTracks("Artist", "Track");

    expect(result).toEqual({
      ok: false,
      error: { type: "ProRequiredError", code: 33, message: "Pro Required" },
    });
  });

  it("maps error 33 by body even when the HTTP status is 4xx", async () => {
    fetchMock.mockResolvedValue({
      status: 403,
      text: async () => JSON.stringify({ error: 33, message: "Pro Required" }),
    });

    const result = await createClient().getArtistInfo("Artist");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe("ProRequiredError");
    }
  });

  it("keeps mapping other api error codes to ApiError", async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      text: async () =>
        JSON.stringify({ error: 10, message: "Invalid API key" }),
    });

    const result = await createClient().getSimilarTracks("Artist", "Track");

    expect(result).toEqual({
      ok: false,
      error: { type: "ApiError", code: 10, message: "Invalid API key" },
    });
  });
});
