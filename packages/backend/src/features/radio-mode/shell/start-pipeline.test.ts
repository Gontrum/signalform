/**
 * Radio Mode — Start pipeline (imperative shell) — integration-style tests
 *
 * Fakes only the network-touching LMS methods (search/play/addToQueue) on
 * top of a real `createLmsClient` instance, following this repo's shell-test
 * convention (see e.g. genre-radio/shell/route.integration.test.ts).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { err, ok } from "@signalform/shared";
import type { AudioQuality } from "@signalform/shared";
import { createLmsClient } from "../../../adapters/lms-client/index.js";
import type {
  LmsClient,
  LmsConfig,
  SearchResult,
} from "../../../adapters/lms-client/index.js";
import { resolvePlayableUrls, playAndQueue } from "./start-pipeline.js";
import { DEFAULT_DIVERSITY_CONFIG } from "../core/types.js";
import type { StartPipelineDeps } from "./start-pipeline.js";
import {
  annotateRadioQueueTracks,
  clearRadioQueueRuntimeState,
  getRadioQueueState,
  recordRadioUrls,
  resetRadioRuntimeState,
  setGenreRadioContext,
  setLovedRadioContext,
  setPersonalRadioContext,
  setRadioRecentArtists,
} from "./radio-state.js";

const defaultLmsConfig: LmsConfig = {
  host: "localhost",
  port: 9000,
  playerId: "00:00:00:00:00:00",
  timeout: 5000,
};

type MockLmsClient = LmsClient & {
  readonly search: ReturnType<typeof vi.fn<LmsClient["search"]>>;
  readonly play: ReturnType<typeof vi.fn<LmsClient["play"]>>;
  readonly addToQueue: ReturnType<typeof vi.fn<LmsClient["addToQueue"]>>;
  readonly getQueue: ReturnType<typeof vi.fn<LmsClient["getQueue"]>>;
};

const createMockLmsClient = (): MockLmsClient => ({
  ...createLmsClient(defaultLmsConfig),
  search: vi
    .fn<LmsClient["search"]>()
    .mockResolvedValue(ok({ tracks: [], tidalAvailable: true })),
  play: vi.fn<LmsClient["play"]>().mockResolvedValue(ok(undefined)),
  addToQueue: vi.fn<LmsClient["addToQueue"]>().mockResolvedValue(ok(undefined)),
  getQueue: vi.fn<LmsClient["getQueue"]>().mockResolvedValue(ok([])),
});

const makeSearchResult = (
  overrides: Partial<SearchResult> = {},
): SearchResult => ({
  id: "1",
  title: "Track",
  artist: "Test Artist",
  album: "Album",
  url: "file:///track.flac",
  source: "local",
  type: "track",
  ...overrides,
});

const flacHiRes: AudioQuality = {
  format: "FLAC",
  bitrate: 4608,
  sampleRate: 96000,
  bitDepth: 24,
  lossless: true,
};

const mp3Low: AudioQuality = {
  format: "MP3",
  bitrate: 128,
  sampleRate: 44100,
  lossless: false,
};

describe("resolvePlayableUrls", () => {
  it("resolves candidates up to maxTracks, ignoring extras once the cap is hit", async () => {
    const mockLmsClient = createMockLmsClient();
    const urls = ["file:///a.flac", "file:///b.flac", "file:///c.flac"];
    let callCount = 0;
    mockLmsClient.search.mockImplementation(async () => {
      const url = urls[callCount] ?? urls[0]!;
      callCount++;
      return ok({
        tracks: [makeSearchResult({ url, artist: "Artist" })],
        tidalAvailable: true,
      });
    });
    const deps: StartPipelineDeps = { lmsClient: mockLmsClient };

    const result = await resolvePlayableUrls(
      deps,
      [
        { artist: "Artist", name: "Song A" },
        { artist: "Artist", name: "Song B" },
        { artist: "Artist", name: "Song C" },
      ],
      2,
    );

    expect(result.playableUrls).toEqual(["file:///a.flac", "file:///b.flac"]);
    // The third candidate is never even searched — the cap check runs before the LMS call.
    expect(mockLmsClient.search).toHaveBeenCalledTimes(2);
  });

  it("skips candidates whose LMS search results don't artist-match", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [makeSearchResult({ artist: "Someone Else" })],
        tidalAvailable: true,
      }),
    );
    const deps: StartPipelineDeps = { lmsClient: mockLmsClient };

    const result = await resolvePlayableUrls(
      deps,
      [{ artist: "Wanted Artist", name: "Song" }],
      8,
    );

    expect(result.playableUrls).toEqual([]);
  });

  it("skips a candidate if the best URL found is already in the accumulated list", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [
          makeSearchResult({ url: "file:///dup.flac", artist: "Artist" }),
        ],
        tidalAvailable: true,
      }),
    );
    const deps: StartPipelineDeps = { lmsClient: mockLmsClient };

    const result = await resolvePlayableUrls(
      deps,
      [
        { artist: "Artist", name: "Song A" },
        { artist: "Artist", name: "Song B" },
      ],
      8,
    );

    expect(result.playableUrls).toEqual(["file:///dup.flac"]);
  });

  it("picks the higher-quality match when a candidate has multiple matching results (quality-aware selection)", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockResolvedValue(
      ok({
        tracks: [
          // Local source with poor quality — the old source-rank-only
          // pickBestResult would have chosen this (local > qobuz > tidal),
          // ignoring audio quality entirely.
          makeSearchResult({
            url: "file:///low-quality-local.mp3",
            artist: "Artist",
            source: "local",
            audioQuality: mp3Low,
          }),
          // Qobuz source with hi-res lossless quality — the quality-aware
          // selectBestTrackUrl must choose this one instead.
          makeSearchResult({
            url: "qobuz:///hires.flac",
            artist: "Artist",
            source: "qobuz",
            audioQuality: flacHiRes,
          }),
        ],
        tidalAvailable: true,
      }),
    );
    const deps: StartPipelineDeps = { lmsClient: mockLmsClient };

    const result = await resolvePlayableUrls(
      deps,
      [{ artist: "Artist", name: "Song" }],
      8,
    );

    expect(result.playableUrls).toEqual(["qobuz:///hires.flac"]);
  });

  it("returns an empty playableUrls array when there are zero matching candidates", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockResolvedValue(
      ok({ tracks: [], tidalAvailable: true }),
    );
    const deps: StartPipelineDeps = { lmsClient: mockLmsClient };

    const result = await resolvePlayableUrls(
      deps,
      [
        { artist: "Artist A", name: "Song A" },
        { artist: "Artist B", name: "Song B" },
      ],
      8,
    );

    expect(result.playableUrls).toEqual([]);
  });

  const resolveEveryQuery = (mockLmsClient: MockLmsClient): void => {
    mockLmsClient.search.mockImplementation(async (query) =>
      ok({
        tracks: [
          makeSearchResult({
            url: `file:///${query}.flac`,
            artist: query.startsWith("Björk") ? "Björk" : "Tricky",
          }),
        ],
        tidalAvailable: true,
      }),
    );
  };

  it("with maxPerArtist skips a second candidate of an accepted artist before searching LMS", async () => {
    const mockLmsClient = createMockLmsClient();
    resolveEveryQuery(mockLmsClient);

    const result = await resolvePlayableUrls(
      { lmsClient: mockLmsClient },
      [
        { artist: "Björk", name: "Joga" },
        { artist: "bjork", name: "Hyperballad" },
        { artist: "Tricky", name: "Overcome" },
      ],
      8,
      { maxPerArtist: 1 },
    );

    expect(result.playableUrls).toEqual([
      "file:///Björk Joga.flac",
      "file:///Tricky Overcome.flac",
    ]);
    expect(mockLmsClient.search.mock.calls).toEqual([
      ["Björk Joga"],
      ["Tricky Overcome"],
    ]);
  });

  it("with maxPerArtist does not count a candidate that failed to resolve against its artist", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockImplementation(async (query) =>
      ok({
        tracks:
          query === "Tricky Missing"
            ? []
            : [
                makeSearchResult({
                  url: `file:///${query}.flac`,
                  artist: "Tricky",
                }),
              ],
        tidalAvailable: true,
      }),
    );

    const result = await resolvePlayableUrls(
      { lmsClient: mockLmsClient },
      [
        { artist: "Tricky", name: "Missing" },
        { artist: "Tricky", name: "Overcome" },
        { artist: "Tricky", name: "Hell Is Round the Corner" },
      ],
      8,
      { maxPerArtist: 1 },
    );

    expect(result.playableUrls).toEqual(["file:///Tricky Overcome.flac"]);
    expect(mockLmsClient.search).toHaveBeenCalledTimes(2);
  });

  it("with maxPerArtist 2 accepts two tracks of an artist and skips the third", async () => {
    const mockLmsClient = createMockLmsClient();
    resolveEveryQuery(mockLmsClient);

    const result = await resolvePlayableUrls(
      { lmsClient: mockLmsClient },
      [
        { artist: "Tricky", name: "Overcome" },
        { artist: "Tricky", name: "Ponderosa" },
        { artist: "Tricky", name: "Aftermath" },
      ],
      8,
      { maxPerArtist: 2 },
    );

    expect(result.playableUrls).toEqual([
      "file:///Tricky Overcome.flac",
      "file:///Tricky Ponderosa.flac",
    ]);
    expect(mockLmsClient.search).toHaveBeenCalledTimes(2);
  });

  it("with maxPerArtist 1 accepts both Air and Air Supply — the cap is per artist, not per name fragment", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockImplementation(async (query) =>
      ok({
        tracks: [
          makeSearchResult({
            url: `file:///${query}.flac`,
            artist: query.startsWith("Air Supply") ? "Air Supply" : "Air",
          }),
        ],
        tidalAvailable: true,
      }),
    );

    const result = await resolvePlayableUrls(
      { lmsClient: mockLmsClient },
      [
        { artist: "Air", name: "La femme d'argent" },
        { artist: "Air Supply", name: "All Out of Love" },
      ],
      8,
      { maxPerArtist: 1 },
    );

    expect(result.playableUrls).toEqual([
      "file:///Air La femme d'argent.flac",
      "file:///Air Supply All Out of Love.flac",
    ]);
    expect(result.artists).toEqual(["Air", "Air Supply"]);
  });

  it("returns the accepted artists parallel to playableUrls, leaving out unresolved candidates", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockImplementation(async (query) =>
      ok({
        tracks:
          query === "Björk Missing"
            ? []
            : [
                makeSearchResult({
                  url: `file:///${query}.flac`,
                  artist: "Tricky",
                }),
              ],
        tidalAvailable: true,
      }),
    );

    const result = await resolvePlayableUrls(
      { lmsClient: mockLmsClient },
      [
        { artist: "Björk", name: "Missing" },
        { artist: "Tricky", name: "Overcome" },
      ],
      8,
    );

    expect(result.playableUrls).toEqual(["file:///Tricky Overcome.flac"]);
    expect(result.artists).toEqual(["Tricky"]);
  });

  it("without maxPerArtist returns every track of the same artist", async () => {
    const mockLmsClient = createMockLmsClient();
    resolveEveryQuery(mockLmsClient);

    const result = await resolvePlayableUrls(
      { lmsClient: mockLmsClient },
      [
        { artist: "Tricky", name: "Overcome" },
        { artist: "Tricky", name: "Ponderosa" },
      ],
      8,
    );

    expect(result.playableUrls).toEqual([
      "file:///Tricky Overcome.flac",
      "file:///Tricky Ponderosa.flac",
    ]);
    expect(mockLmsClient.search).toHaveBeenCalledTimes(2);
  });

  it("skips a URL that differs from an accepted one only by surrounding whitespace", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.search.mockImplementation(async (query) =>
      ok({
        tracks: [
          makeSearchResult({
            artist: query.startsWith("Björk") ? "Björk" : "Tricky",
            url: query.startsWith("Björk")
              ? "file:///shared.flac"
              : " file:///shared.flac ",
          }),
        ],
        tidalAvailable: true,
      }),
    );

    const result = await resolvePlayableUrls(
      { lmsClient: mockLmsClient },
      [
        { artist: "Björk", name: "Hyperballad" },
        { artist: "Tricky", name: "Ponderosa" },
      ],
      8,
    );

    expect(result).toEqual({
      playableUrls: ["file:///shared.flac"],
      artists: ["Björk"],
    });
  });
});

describe("playAndQueue", () => {
  beforeEach(() => {
    resetRadioRuntimeState();
  });

  const queueOf = (
    urls: readonly string[],
  ): Parameters<typeof annotateRadioQueueTracks>[0] =>
    urls.map((url, index) => ({
      id: `track-${index + 1}`,
      position: index + 1,
      title: `Title ${index + 1}`,
      artist: `Artist ${index + 1}`,
      album: "Album",
      duration: 200,
      isCurrent: index === 0,
      url,
    }));

  it("drops every stale radio mode context, radio mark and recent artist", async () => {
    setGenreRadioContext({ genreName: "jazz", page: 3 });
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Misfits"],
      cycle: 1,
    });
    setLovedRadioContext({ username: "testuser" });
    setRadioRecentArtists(["Fleetwood Mac"]);
    recordRadioUrls(["file:///stale.flac"]);

    await playAndQueue({ lmsClient: createMockLmsClient() }, [
      "file:///first.flac",
    ]);

    const state = getRadioQueueState();
    expect(state.genreRadioContext).toBeUndefined();
    expect(state.personalRadioContext).toBeUndefined();
    expect(state.lovedRadioContext).toBeUndefined();
    expect(state.recentArtists).toEqual([]);
    expect(state.radioUrlCounts).toEqual({ "file:///first.flac": 1 });
  });

  it("marks every started URL as radio and leaves a foreign track as user", async () => {
    await playAndQueue({ lmsClient: createMockLmsClient() }, [
      "file:///first.flac",
      " file:///second.flac ",
    ]);

    const projection = annotateRadioQueueTracks(
      queueOf([
        "file:///first.flac",
        "file:///manual.flac",
        "file:///second.flac",
      ]),
    );

    expect(projection.tracks.map((track) => track.addedBy)).toEqual([
      "radio",
      "user",
      "radio",
    ]);
  });

  it("has the started URLs on record before LMS is asked to play", async () => {
    const mockLmsClient = createMockLmsClient();
    const countsAtPlay = vi.fn();
    mockLmsClient.play.mockImplementation(async () => {
      countsAtPlay(getRadioQueueState().radioUrlCounts);
      return ok(undefined);
    });

    await playAndQueue({ lmsClient: mockLmsClient }, [
      "file:///first.flac",
      "file:///second.flac",
    ]);

    expect(countsAtPlay.mock.calls).toEqual([
      [{ "file:///first.flac": 1, "file:///second.flac": 1 }],
    ]);
  });

  it("seeds the recent-artists window with the started artists, replacing the old window", async () => {
    setRadioRecentArtists(["Fleetwood Mac"]);

    await playAndQueue(
      { lmsClient: createMockLmsClient() },
      ["file:///first.flac", "file:///second.flac"],
      ["Björk", "Tricky"],
    );

    expect(getRadioQueueState().recentArtists).toEqual(["Björk", "Tricky"]);
  });

  it("keeps only the newest artists once the diversity window is full", async () => {
    const artists = Array.from(
      { length: DEFAULT_DIVERSITY_CONFIG.windowSize + 2 },
      (_, index) => `Artist ${index + 1}`,
    );

    await playAndQueue(
      { lmsClient: createMockLmsClient() },
      artists.map((_, index) => `file:///${index + 1}.flac`),
      artists,
    );

    expect(getRadioQueueState().recentArtists).toEqual(artists.slice(2));
  });

  it("calls lmsClient.play with the first URL, then addToQueue for the rest in order", async () => {
    const mockLmsClient = createMockLmsClient();
    const deps: StartPipelineDeps = { lmsClient: mockLmsClient };

    await playAndQueue(deps, [
      "file:///first.flac",
      "file:///second.flac",
      "file:///third.flac",
    ]);

    expect(mockLmsClient.play).toHaveBeenCalledTimes(1);
    expect(mockLmsClient.play).toHaveBeenCalledWith("file:///first.flac");
    // addToQueue's own call order reflects the sequential reduce over the tail.
    expect(mockLmsClient.addToQueue.mock.calls).toEqual([
      ["file:///second.flac"],
      ["file:///third.flac"],
    ]);
    // play happens before any addToQueue call — not just "called at some point".
    const playOrder = mockLmsClient.play.mock.invocationCallOrder[0]!;
    const firstAddToQueueOrder =
      mockLmsClient.addToQueue.mock.invocationCallOrder[0]!;
    expect(playOrder).toBeLessThan(firstAddToQueueOrder);
  });

  it("returns the LMS error, restores the previous marks and keeps the contexts when play fails", async () => {
    const mockLmsClient = createMockLmsClient();
    const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;
    mockLmsClient.play.mockResolvedValue(err(lmsDown));
    setGenreRadioContext({ genreName: "jazz", page: 3 });
    setRadioRecentArtists(["Fleetwood Mac"]);
    recordRadioUrls(["file:///stale.flac", "file:///first.flac"]);

    const result = await playAndQueue(
      { lmsClient: mockLmsClient },
      ["file:///first.flac", "file:///second.flac"],
      ["Björk", "Tricky"],
    );

    expect(result).toEqual(err(lmsDown));
    expect(mockLmsClient.addToQueue).not.toHaveBeenCalled();
    const state = getRadioQueueState();
    expect(state.radioUrlCounts).toEqual({
      "file:///stale.flac": 1,
      "file:///first.flac": 1,
    });
    expect(state.recentArtists).toEqual(["Fleetwood Mac"]);
    expect(state.genreRadioContext).toEqual({ genreName: "jazz", page: 3 });
  });

  it("stops adding once its marks were wiped, reports what was queued until then and skips the clamp", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.addToQueue
      .mockResolvedValueOnce(ok(undefined))
      .mockImplementationOnce(async () => {
        clearRadioQueueRuntimeState({ isEnabled: false });
        return ok(undefined);
      });

    const result = await playAndQueue({ lmsClient: mockLmsClient }, [
      "file:///1.flac",
      "file:///2.flac",
      "file:///3.flac",
      "file:///4.flac",
      "file:///5.flac",
      "file:///6.flac",
    ]);

    expect(result).toEqual(ok({ tracksAdded: 3 }));
    expect(mockLmsClient.addToQueue.mock.calls).toEqual([
      ["file:///2.flac"],
      ["file:///3.flac"],
    ]);
    expect(mockLmsClient.getQueue).not.toHaveBeenCalled();
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
  });

  it("adds nothing when its marks were wiped while LMS was starting playback", async () => {
    const mockLmsClient = createMockLmsClient();
    mockLmsClient.play.mockImplementationOnce(async () => {
      clearRadioQueueRuntimeState({ isEnabled: false });
      return ok(undefined);
    });

    const result = await playAndQueue({ lmsClient: mockLmsClient }, [
      "file:///1.flac",
      "file:///2.flac",
    ]);

    expect(result).toEqual(ok({ tracksAdded: 1 }));
    expect(mockLmsClient.addToQueue).not.toHaveBeenCalled();
    expect(mockLmsClient.getQueue).not.toHaveBeenCalled();
  });

  it("keeps the surplus counts when an add fails and the queue cannot be fetched either", async () => {
    const mockLmsClient = createMockLmsClient();
    const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;
    mockLmsClient.addToQueue.mockResolvedValue(err(lmsDown));
    mockLmsClient.getQueue.mockResolvedValue(err(lmsDown));

    const result = await playAndQueue({ lmsClient: mockLmsClient }, [
      "file:///first.flac",
      "file:///second.flac",
    ]);

    expect(result.ok).toBe(true);
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "file:///first.flac": 1,
      "file:///second.flac": 1,
    });
  });
});
