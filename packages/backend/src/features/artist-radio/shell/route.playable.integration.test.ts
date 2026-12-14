import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { err, ok } from "@signalform/shared";
import { createArtistRadioRoute } from "./route.js";
import {
  createLmsClient,
  type LmsClient,
  type SearchResult,
} from "../../../adapters/lms-client/index.js";
import type {
  ArtistTopTrack,
  DiscoveryClient,
} from "../../../adapters/discovery-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import {
  getRadioQueueState,
  resetRadioRuntimeState,
} from "../../radio-mode/shell/radio-state.js";

const SEED_ARTIST = "Radiohead";
const SIMILAR_ARTISTS = [
  "Portishead",
  "Massive Attack",
  "Tricky",
  "Air",
  "Zero 7",
  "Morcheeba",
  "Lamb",
  "Moloko",
];
const MAX_TRACKS = 12;
const BLANK_URL = "   ";
const lmsDown = { type: "NetworkError", message: "ECONNREFUSED" } as const;

const topTrack = (artist: string, name: string): ArtistTopTrack => ({
  name,
  artist,
  playcount: 1000,
  listeners: 500,
  url: `https://example.com/${artist}/${name}`,
});

const topTracksOf = (artist: string): readonly ArtistTopTrack[] =>
  artist === SEED_ARTIST
    ? ["one", "two", "three", "four"].map((name) => topTrack(artist, name))
    : ["first", "second"].map((name) => topTrack(artist, name));

const searchResult = (url: string, artist: string): SearchResult => ({
  id: url,
  title: "Track",
  artist,
  album: "Album",
  url,
  source: "local",
  type: "track",
});

// Two seeds resolve to one file (differently padded) and one seed to a blank URL.
const urlOverrides: Readonly<Record<string, string>> = {
  "Radiohead two": " file:///Radiohead-one.flac ",
  "Portishead first": BLANK_URL,
};

const urlForQuery = (query: string): string =>
  urlOverrides[query] ?? `file:///${query.replaceAll(" ", "-")}.flac`;

const artistOfQuery = (query: string): string =>
  [SEED_ARTIST, ...SIMILAR_ARTISTS].find((artist) =>
    query.startsWith(`${artist} `),
  ) ?? "Unknown";

describe("POST /api/artist-radio/start playable selection", () => {
  let server: FastifyInstance;
  const search = vi.fn<LmsClient["search"]>();
  const play = vi.fn<LmsClient["play"]>();
  const addToQueue = vi.fn<LmsClient["addToQueue"]>();
  const getQueue = vi.fn<LmsClient["getQueue"]>();
  const getArtistTopTracks = vi.fn<DiscoveryClient["getArtistTopTracks"]>();
  const getSimilarArtists = vi.fn<DiscoveryClient["getSimilarArtists"]>();

  const start = async (): Promise<{
    readonly statusCode: number;
    readonly tracksAdded: unknown;
  }> => {
    const response = await server.inject({
      method: "POST",
      url: "/api/artist-radio/start",
      payload: { artistName: SEED_ARTIST },
    });
    return {
      statusCode: response.statusCode,
      tracksAdded: response.json<{ readonly tracksAdded?: number }>()
        .tracksAdded,
    };
  };

  const startedUrls = (): readonly string[] => [
    ...play.mock.calls.map(([url]) => url),
    ...addToQueue.mock.calls.map(([url]) => url),
  ];

  beforeEach(async () => {
    vi.clearAllMocks();
    resetRadioRuntimeState();
    search.mockReset().mockImplementation(async (query) =>
      ok({
        tracks: [searchResult(urlForQuery(query), artistOfQuery(query))],
        tidalAvailable: true,
      }),
    );
    play.mockReset().mockResolvedValue(ok(undefined));
    addToQueue.mockReset().mockResolvedValue(ok(undefined));
    getQueue.mockReset().mockResolvedValue(ok([]));
    getArtistTopTracks
      .mockReset()
      .mockImplementation(async (artist) => ok(topTracksOf(artist)));
    getSimilarArtists.mockReset().mockResolvedValue(
      ok(
        SIMILAR_ARTISTS.map((name) => ({
          name,
          match: 0.9,
          url: `https://example.com/${name}`,
        })),
      ),
    );
    server = Fastify({ logger: false });
    createArtistRadioRoute(
      server,
      {
        ...createLmsClient({
          host: "localhost",
          port: 9000,
          playerId: "00:00:00:00:00:00",
          timeout: 5000,
        }),
        search,
        play,
        addToQueue,
        getQueue,
      },
      { ...createFakes().client, getArtistTopTracks, getSimilarArtists },
    );
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
    resetRadioRuntimeState();
  });

  it("starts the first 12 distinct URLs in seed order, queueing a duplicate across seeds once", async () => {
    const { statusCode, tracksAdded } = await start();

    expect(statusCode).toBe(200);
    const foundInSeedOrder = search.mock.calls.map(([query]) =>
      urlForQuery(query),
    );
    expect(foundInSeedOrder).toHaveLength(20);
    const expected = [
      ...new Set(
        foundInSeedOrder
          .map((url) => url.trim())
          .filter((trimmed) => trimmed !== ""),
      ),
    ].slice(0, MAX_TRACKS);
    expect(startedUrls().map((url) => url.trim())).toEqual(expected);
    expect(startedUrls()).toHaveLength(MAX_TRACKS);
    expect(
      startedUrls().filter(
        (url) => url.trim() === "file:///Radiohead-one.flac",
      ),
    ).toHaveLength(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(tracksAdded).toBe(MAX_TRACKS);
  });

  it("never plays or queues a whitespace-only URL", async () => {
    await start();

    expect(search).toHaveBeenCalledWith("Portishead first");
    expect(startedUrls().filter((url) => url.trim() === "")).toEqual([]);
  });

  it("returns 404 without touching the player when the only match has a whitespace-only URL", async () => {
    getSimilarArtists.mockResolvedValue(ok([]));
    getArtistTopTracks.mockResolvedValue(ok([topTrack(SEED_ARTIST, "one")]));
    search.mockResolvedValue(
      ok({
        tracks: [searchResult(BLANK_URL, SEED_ARTIST)],
        tidalAvailable: true,
      }),
    );

    const { statusCode } = await start();

    expect(statusCode).toBe(404);
    expect(play).not.toHaveBeenCalled();
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
  });

  it("stops queueing at the first failed add and reports only the tracks LMS accepted", async () => {
    addToQueue
      .mockResolvedValueOnce(ok(undefined))
      .mockResolvedValueOnce(err(lmsDown))
      .mockResolvedValue(ok(undefined));

    const { statusCode, tracksAdded } = await start();

    expect(statusCode).toBe(200);
    expect(play).toHaveBeenCalledTimes(1);
    expect(addToQueue).toHaveBeenCalledTimes(2);
    expect(new Set(startedUrls().map((url) => url.trim())).size).toBe(3);
    expect(tracksAdded).toBe(2);
    expect(getQueue).toHaveBeenCalledTimes(1);
  });

  it("holds the replenish guard while it plays and releases it afterwards, also on a failed play (503)", async () => {
    const guardDuringPlay = vi.fn();
    play.mockImplementation(async () => {
      guardDuringPlay(getRadioQueueState().isProcessing);
      return err(lmsDown);
    });

    const { statusCode } = await start();

    expect(statusCode).toBe(503);
    expect(guardDuringPlay.mock.calls).toEqual([[true]]);
    expect(getRadioQueueState().isProcessing).toBe(false);
  });
});
