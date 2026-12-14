import { afterEach, describe, expect, it, vi } from "vitest";
import { ok } from "@signalform/shared";
import type { LbListen } from "../listenbrainz-client/index.js";
import { createFakes } from "./test-fakes.js";

const NOW = 1_800_000_000;
const RECORDING_MBID = "5e6f7a8b-0000-4000-8000-000000000002";

const listensOf = (artist: string): readonly LbListen[] => [
  { artist, track: `${artist} one`, listenedAt: NOW - 10 },
  { artist, track: `${artist} two`, listenedAt: NOW - 20 },
];

afterEach(() => vi.useRealTimers());

describe("discovery client per-call ListenBrainz credentials", () => {
  it("reads top artists for whichever username each call passes", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserTopArtists.mockImplementation(async (username) =>
      ok([{ name: `${username}-favourite`, listenCount: 5 }]),
    );

    const alice = await client.getUserTopArtists("alice-lb", "overall", 5);
    const bob = await client.getUserTopArtists("bob-lb", "overall", 5);

    expect(listenBrainz.getUserTopArtists.mock.calls.map((c) => c[0])).toEqual([
      "alice-lb",
      "bob-lb",
    ]);
    expect(alice.ok && alice.value[0]?.name).toBe("alice-lb-favourite");
    expect(bob.ok && bob.value[0]?.name).toBe("bob-lb-favourite");
  });

  it("keys the listen-history fallback cache by username so users never share history", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
    const { client, listenBrainz } = createFakes();
    listenBrainz.getUserTopRecordings.mockResolvedValue(ok([]));
    listenBrainz.getUserListens.mockImplementation(async (username) =>
      ok(listensOf(username === "alice-lb" ? "Low" : "Slowdive")),
    );

    const alice = await client.getUserTopTracks("alice-lb", "7day", 5);
    const bob = await client.getUserTopTracks("bob-lb", "7day", 5);
    const aliceAgain = await client.getUserTopTracks("alice-lb", "7day", 5);
    const bobAgain = await client.getUserTopTracks("bob-lb", "7day", 5);

    expect(listenBrainz.getUserListens.mock.calls.map((c) => c[0])).toEqual([
      "alice-lb",
      "bob-lb",
    ]);
    expect(alice.ok && alice.value.map((t) => t.artist)).toEqual([
      "Low",
      "Low",
    ]);
    expect(bob.ok && bob.value.map((t) => t.artist)).toEqual([
      "Slowdive",
      "Slowdive",
    ]);
    expect(aliceAgain).toEqual(alice);
    expect(bobAgain).toEqual(bob);
  });

  it("requests recommendations for the passed username", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getCfRecommendations.mockImplementation(async (username) =>
      ok([{ mbid: `${username}-mbid`, score: 1 }]),
    );
    listenBrainz.getRecordingMetadata.mockImplementation(async (mbids) =>
      ok(new Map(mbids.map((mbid) => [mbid, { name: mbid, artist: "A" }]))),
    );

    const alice = await client.getRecommendedTracks("alice-lb", 1);
    const bob = await client.getRecommendedTracks("bob-lb", 1);

    expect(
      listenBrainz.getCfRecommendations.mock.calls.map((c) => c[0]),
    ).toEqual(["alice-lb", "bob-lb"]);
    expect(alice.ok && alice.value[0]?.name).toBe("alice-lb-mbid");
    expect(bob.ok && bob.value[0]?.name).toBe("bob-lb-mbid");
  });

  it("reads loved and recent tracks for the passed username", async () => {
    const { client, listenBrainz } = createFakes();

    await client.getUserLovedTracks("alice-lb", 10);
    await client.getUserRecentTracks("bob-lb", 10);

    expect(listenBrainz.getUserLovedFeedback).toHaveBeenCalledWith(
      "alice-lb",
      10,
    );
    expect(listenBrainz.getUserListens).toHaveBeenCalledWith("bob-lb", 10);
  });

  it("submits scrobbles and now-playing with the token of each call", async () => {
    const { client, listenBrainz } = createFakes();

    await client.scrobble("token-a", {
      artist: "Low",
      track: "Words",
      timestamp: 1,
    });
    await client.nowPlaying("token-b", { artist: "Slowdive", track: "Alison" });

    expect(listenBrainz.submitListen.mock.calls.map((c) => c[0])).toEqual([
      "token-a",
      "token-b",
    ]);
  });

  it("loves with the passed token only", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.lookupRecordingMbid.mockResolvedValue(ok(RECORDING_MBID));

    await client.love("token-b", { artist: "Low", track: "Words" });

    expect(listenBrainz.lookupRecordingMbid).toHaveBeenCalledWith(
      "token-b",
      "Low",
      "Words",
    );
    expect(listenBrainz.submitRecordingFeedback).toHaveBeenCalledWith(
      "token-b",
      RECORDING_MBID,
      1,
    );
  });
});
