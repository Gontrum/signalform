import { describe, expect, it } from "vitest";
import { ok } from "@signalform/shared";
import { createFakes, failWith, LB_TOKEN, networkError } from "./test-fakes.js";

const RECORDING_MBID = "5e6f7a8b-0000-4000-8000-000000000001";
const LASTFM_SESSION = { sessionKey: "lastfm-sk", sharedSecret: "lastfm-ss" };

describe("createDiscoveryClient scrobble", () => {
  it("submits a single listen with the timestamp, track fields and duration in ms", async () => {
    const { client, listenBrainz } = createFakes();

    const result = await client.scrobble({
      artist: "Portishead",
      track: "Roads",
      timestamp: 1765600000,
      duration: 302,
      ...LASTFM_SESSION,
    });

    expect(result).toEqual(ok(undefined));
    expect(listenBrainz.submitListen).toHaveBeenCalledWith(LB_TOKEN, {
      listenType: "single",
      listenedAt: 1765600000,
      artist: "Portishead",
      track: "Roads",
      durationMs: 302_000,
    });
  });

  it("omits durationMs when no duration is given", async () => {
    const { client, listenBrainz } = createFakes();

    await client.scrobble({
      artist: "Portishead",
      track: "Roads",
      timestamp: 1,
      ...LASTFM_SESSION,
    });

    expect(listenBrainz.submitListen.mock.calls[0]?.[1]).not.toHaveProperty(
      "durationMs",
    );
  });

  it("returns an error without calling ListenBrainz when no token is configured", async () => {
    const { client, listenBrainz } = createFakes({ username: "lb-user" });

    const result = await client.scrobble({
      artist: "A",
      track: "T",
      timestamp: 1,
      ...LASTFM_SESSION,
    });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.message).toMatch(/token/i);
    expect(listenBrainz.submitListen).not.toHaveBeenCalled();
  });

  it("passes an adapter error through", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.submitListen.mockImplementation(failWith(networkError));

    const result = await client.scrobble({
      artist: "A",
      track: "T",
      timestamp: 1,
      ...LASTFM_SESSION,
    });

    expect(result).toEqual({ ok: false, error: networkError });
  });

  it("does not consult the read breaker", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserListens.mockImplementation(failWith(networkError));
    await [1, 2, 3, 4, 5].reduce(
      (chain) => chain.then(() => client.getUserRecentTracks("u")),
      Promise.resolve<unknown>(undefined),
    );
    const openRead = await client.getUserRecentTracks("u");
    expect(!openRead.ok && openRead.error.type).toBe("CircuitOpenError");

    const result = await client.scrobble({
      artist: "A",
      track: "T",
      timestamp: 1,
      ...LASTFM_SESSION,
    });

    expect(result).toEqual(ok(undefined));
    expect(listenBrainz.submitListen).toHaveBeenCalledOnce();
  });
});

describe("createDiscoveryClient nowPlaying", () => {
  it("submits a playing_now listen without a timestamp", async () => {
    const { client, listenBrainz } = createFakes();

    const result = await client.nowPlaying({
      artist: "Massive Attack",
      track: "Teardrop",
      duration: 330,
      ...LASTFM_SESSION,
    });

    expect(result).toEqual(ok(undefined));
    expect(listenBrainz.submitListen).toHaveBeenCalledWith(LB_TOKEN, {
      listenType: "playing_now",
      artist: "Massive Attack",
      track: "Teardrop",
      durationMs: 330_000,
    });
  });

  it("returns an error without calling ListenBrainz when no token is configured", async () => {
    const { client, listenBrainz } = createFakes({});

    const result = await client.nowPlaying({
      artist: "A",
      track: "T",
      ...LASTFM_SESSION,
    });

    expect(result.ok).toBe(false);
    expect(listenBrainz.submitListen).not.toHaveBeenCalled();
  });
});

describe.each([
  { method: "love" as const, score: 1 },
  { method: "unlove" as const, score: 0 },
])("createDiscoveryClient $method", ({ method, score }) => {
  const params = { artist: "Radiohead", track: "Creep", ...LASTFM_SESSION };

  it(`looks up the recording and submits feedback score ${score}`, async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.lookupRecordingMbid.mockResolvedValue(ok(RECORDING_MBID));

    const result = await client[method](params);

    expect(result).toEqual(ok(undefined));
    expect(listenBrainz.lookupRecordingMbid).toHaveBeenCalledWith(
      LB_TOKEN,
      "Radiohead",
      "Creep",
    );
    expect(listenBrainz.submitRecordingFeedback).toHaveBeenCalledWith(
      LB_TOKEN,
      RECORDING_MBID,
      score,
    );
  });

  it("returns a not-found error when the recording lookup misses", async () => {
    const { client, listenBrainz } = createFakes();

    const result = await client[method](params);

    expect(!result.ok && result.error.type).toBe("NotFoundError");
    expect(listenBrainz.submitRecordingFeedback).not.toHaveBeenCalled();
  });

  it("returns the lookup error without submitting feedback", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.lookupRecordingMbid.mockImplementation(
      failWith({
        type: "ApiError",
        code: 401,
        message: "bad token",
      }),
    );

    const result = await client[method](params);

    expect(result).toEqual({
      ok: false,
      error: { type: "ApiError", code: 401, message: "bad token" },
    });
    expect(listenBrainz.submitRecordingFeedback).not.toHaveBeenCalled();
  });

  it("returns the feedback error when submission fails", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.lookupRecordingMbid.mockResolvedValue(ok(RECORDING_MBID));
    listenBrainz.submitRecordingFeedback.mockImplementation(
      failWith(networkError),
    );

    expect(await client[method](params)).toEqual({
      ok: false,
      error: networkError,
    });
  });

  it("returns an error without calling ListenBrainz when no token is configured", async () => {
    const { client, listenBrainz } = createFakes({ username: "lb-user" });

    const result = await client[method](params);

    expect(result.ok).toBe(false);
    expect(listenBrainz.lookupRecordingMbid).not.toHaveBeenCalled();
    expect(listenBrainz.submitRecordingFeedback).not.toHaveBeenCalled();
  });
});
