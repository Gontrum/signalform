import Fastify, { type FastifyInstance } from "fastify";
import type { Result } from "@signalform/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLoveRoute } from "./route.js";
import type {
  AppConfig,
  ConfigError,
} from "../../../infrastructure/config/index.js";
import type {
  DiscoveryClient,
  DiscoveryError,
} from "../../../adapters/discovery-client/index.js";

type ConfigModule = typeof import("../../../infrastructure/config/index.js");
type LoadConfigFn = (configPath?: string) => Result<AppConfig, ConfigError>;

type MockedConfigModule = ConfigModule & {
  readonly loadConfig: ReturnType<typeof vi.fn<LoadConfigFn>>;
};

type LoveResult = Result<void, DiscoveryError>;

type MockDiscoveryClient = DiscoveryClient & {
  readonly love: ReturnType<typeof vi.fn<DiscoveryClient["love"]>>;
  readonly unlove: ReturnType<typeof vi.fn<DiscoveryClient["unlove"]>>;
};

const isMockFunction = (value: unknown): value is ReturnType<typeof vi.fn> => {
  return typeof value === "function" && "mock" in value;
};

const isMockedConfigModule = (
  value: ConfigModule,
): value is MockedConfigModule => {
  return isMockFunction(value.loadConfig);
};

vi.mock("../../../infrastructure/config", async (importOriginal) => {
  const actual = await importOriginal<ConfigModule>();
  return {
    ...actual,
    loadConfig: vi.fn<LoadConfigFn>(),
  } satisfies Partial<MockedConfigModule>;
});

const getConfigModule = async (): Promise<MockedConfigModule> => {
  const module = await import("../../../infrastructure/config/index.js");
  expect(isMockedConfigModule(module)).toBe(true);
  return isMockedConfigModule(module)
    ? module
    : { ...module, loadConfig: vi.fn<LoadConfigFn>() };
};

const makeBaseConfig = (): AppConfig => ({
  lmsHost: "localhost",
  lmsPort: 9000,
  playerId: "00:00:00:00:00:00",
  fanartApiKey: "",
  language: "en",
  personalRadioEnabled: false,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
  listenBrainzUsername: "lb-user",
  listenBrainzToken: "lb-token",
});

const makeMockClient = (): MockDiscoveryClient => ({
  getSimilarTracks: vi.fn<DiscoveryClient["getSimilarTracks"]>(),
  getSimilarArtists: vi.fn<DiscoveryClient["getSimilarArtists"]>(),
  getArtistInfo: vi.fn<DiscoveryClient["getArtistInfo"]>(),
  getAlbumInfo: vi.fn<DiscoveryClient["getAlbumInfo"]>(),
  getArtistTopTracks: vi.fn<DiscoveryClient["getArtistTopTracks"]>(),
  getArtistTopAlbums: vi.fn<DiscoveryClient["getArtistTopAlbums"]>(),
  getTagTopTracks: vi.fn<DiscoveryClient["getTagTopTracks"]>(),
  searchTags: vi.fn<DiscoveryClient["searchTags"]>(),
  getUserTopArtists: vi.fn<DiscoveryClient["getUserTopArtists"]>(),
  getUserTopTracks: vi.fn<DiscoveryClient["getUserTopTracks"]>(),
  getUserLovedTracks: vi.fn<DiscoveryClient["getUserLovedTracks"]>(),
  getUserRecentTracks: vi.fn<DiscoveryClient["getUserRecentTracks"]>(),
  getRecommendedTracks: vi.fn<DiscoveryClient["getRecommendedTracks"]>(),
  nowPlaying: vi.fn<DiscoveryClient["nowPlaying"]>(),
  scrobble: vi.fn<DiscoveryClient["scrobble"]>(),
  love: vi
    .fn<DiscoveryClient["love"]>()
    .mockResolvedValue({ ok: true, value: undefined } satisfies LoveResult),
  unlove: vi
    .fn<DiscoveryClient["unlove"]>()
    .mockResolvedValue({ ok: true, value: undefined } satisfies LoveResult),
});

const makeServer = (client: MockDiscoveryClient): FastifyInstance => {
  const server = Fastify({ logger: false });
  createLoveRoute(server, client);
  return server;
};

const PAYLOAD = { artist: "Madonna", track: "Like a Prayer" } as const;

const ALICE = {
  id: "u-alice",
  name: "Alice",
  listenBrainzUsername: "alice-lb",
  listenBrainzToken: "alice-token",
};
const BOB = {
  id: "u-bob",
  name: "Bob",
  listenBrainzUsername: "bob-lb",
  listenBrainzToken: "bob-token",
};
const INNA = { id: "u-inna", name: "Inna" };

const mockConfig = async (config: AppConfig): Promise<void> => {
  const configModule = await getConfigModule();
  configModule.loadConfig.mockReturnValue({ ok: true, value: config });
};

describe.each([
  { method: "POST", action: "love", verb: "love" },
  { method: "DELETE", action: "unlove", verb: "unlove" },
] as const)("$method /api/love", ({ method, action, verb }) => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it(`returns 204 and calls ${action} with the global token on an install without profiles`, async () => {
    await mockConfig(makeBaseConfig());
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(204);
    expect(client[action]).toHaveBeenCalledWith("lb-token", {
      artist: "Madonna",
      track: "Like a Prayer",
    });
  });

  it("uses the global token for an unknown user header when no profiles exist", async () => {
    await mockConfig(makeBaseConfig());
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      headers: { "x-signalform-user": "ghost" },
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(204);
    expect(client[action]).toHaveBeenCalledWith("lb-token", PAYLOAD);
  });

  it("uses the requesting user's own token, never another user's or the global one", async () => {
    await mockConfig({ ...makeBaseConfig(), users: [ALICE, BOB] });
    const client = makeMockClient();
    const server = makeServer(client);

    const asAlice = await server.inject({
      method,
      url: "/api/love",
      headers: { "x-signalform-user": ALICE.id },
      payload: PAYLOAD,
    });
    const asBob = await server.inject({
      method,
      url: "/api/love",
      headers: { "x-signalform-user": BOB.id },
      payload: PAYLOAD,
    });

    expect(asAlice.statusCode).toBe(204);
    expect(asBob.statusCode).toBe(204);
    expect(client[action].mock.calls.map((call) => call[0])).toEqual([
      "alice-token",
      "bob-token",
    ]);
  });

  it("returns 400 for a user without own credentials among two profiles", async () => {
    await mockConfig({ ...makeBaseConfig(), users: [ALICE, INNA] });
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      headers: { "x-signalform-user": INNA.id },
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "No ListenBrainz token configured",
    });
    expect(client[action]).not.toHaveBeenCalled();
  });

  it("returns 400 without a user header among two profiles", async () => {
    await mockConfig({ ...makeBaseConfig(), users: [ALICE, BOB] });
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(400);
    expect(client[action]).not.toHaveBeenCalled();
  });

  it("uses the global token for the only profile without own credentials", async () => {
    await mockConfig({ ...makeBaseConfig(), users: [INNA] });
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      headers: { "x-signalform-user": INNA.id },
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(204);
    expect(client[action]).toHaveBeenCalledWith("lb-token", PAYLOAD);
  });

  it("returns 400 when artist is missing", async () => {
    await mockConfig(makeBaseConfig());
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      payload: { track: "Like a Prayer" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Invalid request body" });
    expect(client[action]).not.toHaveBeenCalled();
  });

  it("returns 400 without a ListenBrainz token", async () => {
    await mockConfig({ ...makeBaseConfig(), listenBrainzToken: undefined });
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "No ListenBrainz token configured",
    });
    expect(client[action]).not.toHaveBeenCalled();
  });

  it("returns 500 when the config cannot be loaded", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: false,
      error: { type: "PARSE_ERROR", message: "bad json" },
    });
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: "Failed to load configuration" });
  });

  it(`returns 502 when ${action} fails upstream`, async () => {
    await mockConfig(makeBaseConfig());
    const client = makeMockClient();
    client[action].mockResolvedValue({
      ok: false,
      error: { type: "NetworkError", message: "down" },
    });
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/love",
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual({
      error: `Failed to ${verb} track on ListenBrainz`,
    });
  });

  it("no longer serves the retired love path", async () => {
    await mockConfig(makeBaseConfig());
    const client = makeMockClient();
    const server = makeServer(client);

    const response = await server.inject({
      method,
      url: "/api/lastfm/love",
      payload: PAYLOAD,
    });

    expect(response.statusCode).toBe(404);
    expect(client[action]).not.toHaveBeenCalled();
  });
});
