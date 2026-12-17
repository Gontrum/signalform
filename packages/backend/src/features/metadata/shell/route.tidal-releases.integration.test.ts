import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { err, ok } from "@signalform/shared";
import { createMetadataRoute } from "./route.js";
import {
  createLmsClient,
  type LmsClient,
  type LmsConfig,
  type LmsError,
  type TidalArtistSection,
} from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";

const config: LmsConfig = {
  host: "localhost",
  port: 9000,
  playerId: "00:00:00:00:00:00",
  timeout: 5000,
};

const unusedDiscoveryClient: DiscoveryClient = {
  getSimilarTracks: vi.fn(),
  getSimilarArtists: vi.fn(),
  getArtistInfo: vi.fn(),
  getAlbumInfo: vi.fn(),
  getArtistTopTracks: vi.fn(),
  getArtistTopAlbums: vi.fn(),
  getTagTopTracks: vi.fn(),
  searchTags: vi.fn(),
  getUserTopArtists: vi.fn(),
  getUserTopTracks: vi.fn(),
  getUserLovedTracks: vi.fn(),
  getUserRecentTracks: vi.fn(),
  getRecommendedTracks: vi.fn(),
  nowPlaying: vi.fn(),
  scrobble: vi.fn(),
  love: vi.fn(),
  unlove: vi.fn(),
};

const networkError: LmsError = {
  type: "NetworkError",
  message: "ECONNREFUSED",
};

const artistId = "7_radiohead.2.1";

type SectionResult = Awaited<ReturnType<LmsClient["getTidalArtistAlbums"]>>;

const sectionResults: Readonly<Record<TidalArtistSection, SectionResult>> = {
  albums: ok({
    albums: [{ id: `${artistId}.1.0`, name: "OK Computer" }],
    count: 1,
  }),
  singles: ok({
    albums: [
      { id: `${artistId}.2.0`, name: "Creep", image: "/imageproxy/creep.jpg" },
      { id: `${artistId}.2.1`, name: "Airbag" },
    ],
    count: 2,
  }),
  compilations: ok({
    albums: [
      {
        id: `${artistId}.3.0`,
        name: "The Best Of",
        image: "/imageproxy/best-of.jpg",
      },
    ],
    count: 1,
  }),
};

const expectedSingles = [
  {
    id: `${artistId}.2.0`,
    title: "Creep",
    artist: "Radiohead",
    source: "tidal",
    coverArtUrl: "http://localhost:9000/imageproxy/creep.jpg",
  },
  {
    id: `${artistId}.2.1`,
    title: "Airbag",
    artist: "Radiohead",
    source: "tidal",
  },
];

const expectedCompilations = [
  {
    id: `${artistId}.3.0`,
    title: "The Best Of",
    artist: "Radiohead",
    source: "tidal",
    coverArtUrl: "http://localhost:9000/imageproxy/best-of.jpg",
  },
];

describe("GET /api/artist/tidal-releases", () => {
  let server: FastifyInstance;
  const searchTidalArtists = vi.fn<LmsClient["searchTidalArtists"]>();
  const getTidalArtistAlbums = vi.fn<LmsClient["getTidalArtistAlbums"]>();

  const mockSections = (
    overrides: Partial<Record<TidalArtistSection, SectionResult>> = {},
  ): void => {
    getTidalArtistAlbums.mockImplementation(
      async (_artistId, _offset, _limit, section = "albums") =>
        overrides[section] ?? sectionResults[section],
    );
  };

  const get = (
    query: string,
  ): Promise<{ readonly statusCode: number; readonly body: unknown }> =>
    server
      .inject({ method: "GET", url: `/api/artist/tidal-releases${query}` })
      .then((response) => ({
        statusCode: response.statusCode,
        body: response.json<unknown>(),
      }));

  beforeEach(async () => {
    vi.resetAllMocks();
    searchTidalArtists.mockResolvedValue(
      ok({
        artists: [
          { id: "7_radiohead.2.0", name: "Radiohead Tribute" },
          { id: artistId, name: "Radiohead" },
        ],
        count: 2,
      }),
    );
    mockSections();
    server = Fastify({ logger: false });
    createMetadataRoute(
      server,
      { ...createLmsClient(config), searchTidalArtists, getTidalArtistAlbums },
      config,
      unusedDiscoveryClient,
    );
    await server.ready();
  });

  afterEach(async () => {
    await server.close();
  });

  it("returns the singles and compilations of the matching artist", async () => {
    const response = await get("?name=Radiohead");

    expect(response).toEqual({
      statusCode: 200,
      body: { singles: expectedSingles, compilations: expectedCompilations },
    });
    expect(getTidalArtistAlbums.mock.calls).toEqual([
      [artistId, 0, 250, "singles"],
      [artistId, 0, 250, "compilations"],
    ]);
  });

  it.each([
    ["missing", ""],
    ["blank", "?name=%20%20"],
  ])("returns 400 when name is %s", async (_label, query) => {
    const response = await get(query);

    expect(response).toEqual({
      statusCode: 400,
      body: { message: "Artist name is required", code: "INVALID_INPUT" },
    });
    expect(searchTidalArtists).not.toHaveBeenCalled();
  });

  it("returns 503 when the artist search fails", async () => {
    searchTidalArtists.mockResolvedValue(err(networkError));

    const response = await get("?name=Radiohead");

    expect(response).toEqual({
      statusCode: 503,
      body: { message: "LMS not reachable", code: "LMS_UNREACHABLE" },
    });
    expect(getTidalArtistAlbums).not.toHaveBeenCalled();
  });

  it("returns 503 when both sections fail", async () => {
    mockSections({
      singles: err(networkError),
      compilations: err(networkError),
    });

    const response = await get("?name=Radiohead");

    expect(response).toEqual({
      statusCode: 503,
      body: { message: "LMS not reachable", code: "LMS_UNREACHABLE" },
    });
  });

  it("returns empty singles when only the singles section fails", async () => {
    mockSections({ singles: err(networkError) });

    const response = await get("?name=Radiohead");

    expect(response).toEqual({
      statusCode: 200,
      body: { singles: [], compilations: expectedCompilations },
    });
  });

  it("returns empty compilations when only the compilations section fails", async () => {
    mockSections({ compilations: err(networkError) });

    const response = await get("?name=Radiohead");

    expect(response).toEqual({
      statusCode: 200,
      body: { singles: expectedSingles, compilations: [] },
    });
  });

  it("returns empty lists when no Tidal artist matches exactly", async () => {
    const response = await get("?name=Radio");

    expect(response).toEqual({
      statusCode: 200,
      body: { singles: [], compilations: [] },
    });
    expect(getTidalArtistAlbums).not.toHaveBeenCalled();
  });
});
