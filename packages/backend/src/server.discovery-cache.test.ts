import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import { ok } from "@signalform/shared";
import type { AppConfig } from "./infrastructure/config/index.js";

type MockLogger = {
  readonly log: ReturnType<typeof vi.fn>;
  readonly warn: ReturnType<typeof vi.fn>;
  readonly info: ReturnType<typeof vi.fn>;
  readonly error: ReturnType<typeof vi.fn>;
};

const APP_CONFIG: AppConfig = {
  lmsHost: "127.0.0.1",
  lmsPort: 9000,
  playerId: "aa:bb:cc:dd:ee:ff",
  fanartApiKey: "fanart-key",
  language: "en",
  personalRadioEnabled: false,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
};

const loadConfigMock = vi.fn();
const createLoggerMock = vi.fn();
const createDiscoveryClientMock = vi.fn();
const createDiscogsClientMock = vi.fn();
const createListenBrainzClientMock = vi.fn();
const setupWebSocketMock = vi.fn();
const startStatusPollingMock = vi.fn();
const registerFrontendDeliveryMock = vi.fn();
const createRadioEngineMock = vi.fn();

vi.mock("./infrastructure/config", () => ({
  loadConfig: loadConfigMock,
}));

vi.mock("./infrastructure/logger.js", () => ({
  createLogger: createLoggerMock,
}));

vi.mock("./adapters/discovery-client", () => ({
  createDiscoveryClient: createDiscoveryClientMock,
}));

vi.mock("./adapters/discogs-client", () => ({
  createDiscogsClient: createDiscogsClientMock,
}));

vi.mock("./adapters/listenbrainz-client/index.js", () => ({
  createListenBrainzClient: createListenBrainzClientMock,
}));

vi.mock("./infrastructure/websocket", () => ({
  setupWebSocket: setupWebSocketMock,
  startStatusPolling: startStatusPollingMock,
}));

vi.mock("./features/radio-mode/index.js", async () => {
  const actual = await vi.importActual<
    typeof import("./features/radio-mode/index.js")
  >("./features/radio-mode/index.js");

  return {
    ...actual,
    createRadioEngine: createRadioEngineMock,
  };
});

vi.mock("./infrastructure/frontend-delivery.js", async () => {
  const actual = await vi.importActual<
    typeof import("./infrastructure/frontend-delivery.js")
  >("./infrastructure/frontend-delivery.js");

  return {
    ...actual,
    registerFrontendDelivery: registerFrontendDeliveryMock,
  };
});

describe("createServer discovery dependencies", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    loadConfigMock.mockReturnValue(ok(APP_CONFIG));
    const logger: MockLogger = {
      log: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
    };
    createLoggerMock.mockReturnValue(logger);
    createDiscoveryClientMock.mockReturnValue({
      getSimilarTracks: vi.fn(),
      getSimilarArtists: vi.fn(),
      getArtistInfo: vi.fn(),
      getAlbumInfo: vi.fn(),
      getArtistTopTracks: vi.fn(),
      getArtistTopAlbums: vi.fn(),
    });
    createDiscogsClientMock.mockReturnValue({
      searchReleases: vi.fn(),
      getArtistProfile: vi.fn(),
      getMaster: vi.fn(),
      searchArtists: vi.fn(),
      searchMasters: vi.fn(),
    });
    setupWebSocketMock.mockImplementation(() => ({
      close: vi.fn((callback?: () => void) => callback?.()),
      to: vi.fn(() => ({ emit: vi.fn() })),
      sockets: { sockets: new Map() },
    }));
    startStatusPollingMock.mockImplementation(() => vi.fn());
    registerFrontendDeliveryMock.mockResolvedValue(false);
    createRadioEngineMock.mockReturnValue({
      handleQueueEnd: vi.fn(),
      replenishAfterRemoval: vi.fn(),
      setModeEnabled: vi.fn(),
    });
  });

  afterEach(async () => {
    const { getLmsRegistry } = await import("./infrastructure/lms-registry.js");
    getLmsRegistry().stopAll();
  });

  it("loads the configured Discogs token lazily for client requests", async () => {
    const { createServer } = await import("./server.js");
    await createServer();

    expect(createDiscogsClientMock).toHaveBeenCalledTimes(1);
    const [getToken] = createDiscogsClientMock.mock.calls[0] ?? [];
    expect(getToken).toBeTypeOf("function");

    loadConfigMock.mockReturnValue(
      ok({ ...APP_CONFIG, discogsToken: "updated-token" }),
    );
    expect(getToken?.()).toBe("updated-token");
  });

  it("loads the configured ListenBrainz token lazily for read requests", async () => {
    const { createServer } = await import("./server.js");
    await createServer();

    expect(createListenBrainzClientMock).toHaveBeenCalledTimes(1);
    const config: unknown = createListenBrainzClientMock.mock.calls[0]?.[0];
    const getToken =
      typeof config === "object" && config !== null && "getToken" in config
        ? config.getToken
        : undefined;
    expect(getToken).toBeTypeOf("function");
    if (typeof getToken !== "function") {
      return;
    }
    expect(getToken()).toBeUndefined();

    loadConfigMock.mockReturnValue(
      ok({ ...APP_CONFIG, listenBrainzToken: "lb-token" }),
    );
    expect(getToken()).toBe("lb-token");

    loadConfigMock.mockReturnValue(
      ok({ ...APP_CONFIG, listenBrainzToken: " " }),
    );
    expect(getToken()).toBeUndefined();
  });

  it("stores the discovery cache next to config.json and logs cache errors at warn", async () => {
    const { createServer } = await import("./server.js");

    await createServer();

    const deps: unknown = createDiscoveryClientMock.mock.calls[0]?.[0];
    expect(deps).toMatchObject({
      cacheFilePath: path.join(process.cwd(), "discovery-cache.json"),
    });
    const onCacheError =
      typeof deps === "object" && deps !== null && "onCacheError" in deps
        ? deps.onCacheError
        : undefined;
    expect(onCacheError).toBeTypeOf("function");
    if (typeof onCacheError === "function") {
      onCacheError("disk full");
    }
    const logger: MockLogger | undefined =
      createLoggerMock.mock.results[0]?.value;
    expect(logger?.warn).toHaveBeenCalledWith("disk full", {
      event: "discovery.cache_error",
    });
  });

  it("stores the radio state next to config.json", async () => {
    const { createServer } = await import("./server.js");

    await createServer();

    expect(createRadioEngineMock).toHaveBeenCalledTimes(1);
    expect(createRadioEngineMock.mock.calls[0]?.[5]).toEqual({
      stateFilePath: path.join(process.cwd(), "radio-state.json"),
    });
  });
});
