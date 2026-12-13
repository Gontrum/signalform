import Fastify from "fastify";
import type { Result } from "@signalform/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { maskConfig, mergeConfigUpdate } from "../core/service.js";
import { createConfigRoute } from "./route.js";
import type {
  AppConfig,
  ConfigError,
} from "../../../infrastructure/config/index.js";

type JsonRecord = { readonly [key: string]: unknown };
type ConfigModule = typeof import("../../../infrastructure/config/index.js");
type LoadConfigFn = (configPath?: string) => Result<AppConfig, ConfigError>;
type SaveConfigFn = (
  config: AppConfig,
  configPath?: string,
) => Result<void, ConfigError>;

type MockedConfigModule = ConfigModule & {
  readonly loadConfig: ReturnType<typeof vi.fn<LoadConfigFn>>;
  readonly saveConfig: ReturnType<typeof vi.fn<SaveConfigFn>>;
};

const isMockFunction = (value: unknown): value is ReturnType<typeof vi.fn> => {
  return typeof value === "function" && "mock" in value;
};

const isJsonRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isMockedConfigModule = (
  value: ConfigModule,
): value is MockedConfigModule => {
  return isMockFunction(value.loadConfig) && isMockFunction(value.saveConfig);
};

const readJsonRecord = (body: string): JsonRecord => {
  const parsed: unknown = JSON.parse(body);
  expect(isJsonRecord(parsed)).toBe(true);

  return isJsonRecord(parsed) ? parsed : {};
};

vi.mock("../../../infrastructure/config", async (importOriginal) => {
  const actual = await importOriginal<ConfigModule>();
  return {
    ...actual,
    loadConfig: vi.fn<LoadConfigFn>(),
    saveConfig: vi.fn<SaveConfigFn>(),
  } satisfies Partial<MockedConfigModule>;
});

const getConfigModule = async (): Promise<MockedConfigModule> => {
  const module = await import("../../../infrastructure/config/index.js");
  expect(isMockedConfigModule(module)).toBe(true);
  return isMockedConfigModule(module)
    ? module
    : {
        ...module,
        loadConfig: vi.fn<LoadConfigFn>(),
        saveConfig: vi.fn<SaveConfigFn>(),
      };
};

const makeServer = (): ReturnType<typeof Fastify> => {
  const server = Fastify({ logger: false });
  createConfigRoute(server);
  return server;
};

const makeConfig = (): AppConfig => ({
  lmsHost: "192.168.1.100",
  lmsPort: 9000,
  playerId: "aa:bb:cc:dd:ee:ff",
  fanartApiKey: "test-fanart",
  language: "en",
  personalRadioEnabled: false,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
});

describe("GET /api/config", () => {
  beforeEach((): void => {
    vi.clearAllMocks();
  });

  afterEach((): void => {
    vi.restoreAllMocks();
  });

  it("returns 200 with masked config including language", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });

    const server = makeServer();
    const response = await server.inject({ method: "GET", url: "/api/config" });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["lmsHost"]).toBe("192.168.1.100");
    expect(body["lmsPort"]).toBe(9000);
    expect(body["playerId"]).toBe("aa:bb:cc:dd:ee:ff");
    expect(body["fanartApiKey"]).toBeUndefined();
    expect(
      Object.keys(body).filter((key) => key.toLowerCase().startsWith("last")),
    ).toEqual([]);
    expect(body["users"]).toBeUndefined();
    expect(body["hasFanartKey"]).toBe(true);
    expect(body["isConfigured"]).toBe(true);
    expect(body["language"]).toBe("en");
  });

  it("returns 500 when config cannot be loaded", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: false,
      error: { type: "PARSE_ERROR", message: "bad json" },
    });

    const server = makeServer();
    const response = await server.inject({ method: "GET", url: "/api/config" });

    expect(response.statusCode).toBe(500);
  });
});

describe("PUT /api/config", () => {
  beforeEach((): void => {
    vi.clearAllMocks();
  });

  afterEach((): void => {
    vi.restoreAllMocks();
  });

  it("returns 200 with updated masked config", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });
    configModule.saveConfig.mockReturnValue({
      ok: true,
      value: undefined,
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { playerId: "ff:ee:dd:cc:bb:aa" },
    });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["playerId"]).toBe("ff:ee:dd:cc:bb:aa");
    expect(body["lmsHost"]).toBe("192.168.1.100");
    expect(body["language"]).toBe("en");
  });

  it("returns 400 for invalid port", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { lmsPort: 99999 },
    });

    expect(response.statusCode).toBe(400);
  });

  it("returns 500 when save fails", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });
    configModule.saveConfig.mockReturnValue({
      ok: false,
      error: { type: "WRITE_ERROR", message: "disk full" },
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { lmsHost: "192.168.1.200" },
    });

    expect(response.statusCode).toBe(500);
  });

  it("allows clearing API keys by passing empty string", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });
    configModule.saveConfig.mockReturnValue({
      ok: true,
      value: undefined,
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { fanartApiKey: "" },
    });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["hasFanartKey"]).toBe(false);
  });

  it("ignores retired credential fields in the update and never persists them", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });
    configModule.saveConfig.mockReturnValue({
      ok: true,
      value: undefined,
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: {
        language: "de",
        lastFmApiKey: "legacy-key",
        lastFmSharedSecret: "legacy-secret",
        users: [{ id: "u1", name: "Alice" }],
      },
    });

    expect(response.statusCode).toBe(200);
    const saved = configModule.saveConfig.mock.calls[0]?.[0];
    expect(saved).toEqual({ ...makeConfig(), language: "de" });
  });

  it("allows updating language to 'de' and returns it in response", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });
    configModule.saveConfig.mockReturnValue({
      ok: true,
      value: undefined,
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { language: "de" },
    });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["language"]).toBe("de");
  });

  it("accepts and persists a valid lmsMacAddress", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });
    configModule.saveConfig.mockReturnValue({
      ok: true,
      value: undefined,
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { lmsMacAddress: "00:11:22:33:44:55" },
    });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["lmsMacAddress"]).toBe("00:11:22:33:44:55");
    expect(configModule.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ lmsMacAddress: "00:11:22:33:44:55" }),
    );
  });

  it("clears the lmsMacAddress when null is sent", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: { ...makeConfig(), lmsMacAddress: "00:11:22:33:44:55" },
    });
    configModule.saveConfig.mockReturnValue({
      ok: true,
      value: undefined,
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { lmsMacAddress: null },
    });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["lmsMacAddress"]).toBeUndefined();
    expect(configModule.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ lmsMacAddress: undefined }),
    );
  });

  it("clears the lmsMacAddress when an empty string is sent", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: { ...makeConfig(), lmsMacAddress: "00:11:22:33:44:55" },
    });
    configModule.saveConfig.mockReturnValue({
      ok: true,
      value: undefined,
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { lmsMacAddress: "" },
    });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["lmsMacAddress"]).toBeUndefined();
  });

  it("rejects an invalid lmsMacAddress format", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { lmsMacAddress: "not-a-mac" },
    });

    expect(response.statusCode).toBe(400);
    const body = readJsonRecord(response.body);
    expect(body["message"]).toContain("Not a valid MAC address");
    expect(configModule.saveConfig).not.toHaveBeenCalled();
  });

  it("rejects invalid language values", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: makeConfig(),
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { language: "fr" },
    });

    expect(response.statusCode).toBe(400);
  });
});

describe("PUT /api/config discogsToken", () => {
  const withPersistedConfig = async (
    initial: AppConfig,
  ): Promise<MockedConfigModule> => {
    const configModule = await getConfigModule();
    let stored: AppConfig = initial;

    configModule.loadConfig.mockImplementation(() => ({
      ok: true,
      value: stored,
    }));
    configModule.saveConfig.mockImplementation((config: AppConfig) => {
      stored = config;
      return { ok: true, value: undefined };
    });

    return configModule;
  };

  beforeEach((): void => {
    vi.clearAllMocks();
  });

  afterEach((): void => {
    vi.restoreAllMocks();
  });

  it("stores a discogsToken and reports it as present without echoing its value", async () => {
    const configModule = await withPersistedConfig(makeConfig());

    const server = makeServer();
    const putResponse = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { discogsToken: "super-secret-discogs-token" },
    });

    expect(putResponse.statusCode).toBe(200);
    expect(putResponse.body).not.toContain("super-secret-discogs-token");
    expect(configModule.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ discogsToken: "super-secret-discogs-token" }),
    );

    const getResponse = await server.inject({
      method: "GET",
      url: "/api/config",
    });

    expect(getResponse.statusCode).toBe(200);
    expect(readJsonRecord(getResponse.body)["hasDiscogsToken"]).toBe(true);
    expect(getResponse.body).not.toContain("super-secret-discogs-token");
  });

  it("clears the discogsToken when an empty string is sent", async () => {
    await withPersistedConfig({
      ...makeConfig(),
      discogsToken: "super-secret-discogs-token",
    });

    const server = makeServer();
    const putResponse = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { discogsToken: "" },
    });

    expect(putResponse.statusCode).toBe(200);

    const getResponse = await server.inject({
      method: "GET",
      url: "/api/config",
    });

    expect(readJsonRecord(getResponse.body)["hasDiscogsToken"]).toBe(false);
  });

  it("keeps an existing discogsToken when the field is absent from the update", async () => {
    const configModule = await withPersistedConfig({
      ...makeConfig(),
      discogsToken: "super-secret-discogs-token",
    });

    const server = makeServer();
    const putResponse = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { language: "de" },
    });

    expect(putResponse.statusCode).toBe(200);
    expect(configModule.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        discogsToken: "super-secret-discogs-token",
        language: "de",
      }),
    );

    const getResponse = await server.inject({
      method: "GET",
      url: "/api/config",
    });

    expect(readJsonRecord(getResponse.body)["hasDiscogsToken"]).toBe(true);
  });

  it("rejects a non-string discogsToken", async () => {
    const configModule = await withPersistedConfig({
      ...makeConfig(),
      discogsToken: "super-secret-discogs-token",
    });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { discogsToken: 12345 },
    });

    expect(response.statusCode).toBe(400);
    expect(readJsonRecord(response.body)["code"]).toBe("VALIDATION_ERROR");
    expect(configModule.saveConfig).not.toHaveBeenCalled();
  });
});

describe("PUT /api/config listenBrainz fields", () => {
  beforeEach((): void => {
    vi.clearAllMocks();
  });

  afterEach((): void => {
    vi.restoreAllMocks();
  });

  it("keeps listenBrainz username and token on an unrelated settings save without echoing the token", async () => {
    const configModule = await getConfigModule();
    configModule.loadConfig.mockReturnValue({
      ok: true,
      value: {
        ...makeConfig(),
        listenBrainzUsername: "lb-user",
        listenBrainzToken: "super-secret-listenbrainz-token",
      },
    });
    configModule.saveConfig.mockReturnValue({ ok: true, value: undefined });

    const server = makeServer();
    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { language: "de" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain("super-secret-listenbrainz-token");
    expect(configModule.saveConfig).toHaveBeenCalledTimes(1);
    const saved = configModule.saveConfig.mock.calls[0]?.[0];
    expect(saved?.language).toBe("de");
    expect(saved?.listenBrainzUsername).toBe("lb-user");
    expect(saved?.listenBrainzToken).toBe("super-secret-listenbrainz-token");
  });
});

describe("GET and PUT /api/config listenBrainz credentials", () => {
  const withPersistedConfig = async (
    initial: AppConfig,
  ): Promise<MockedConfigModule> => {
    const configModule = await getConfigModule();
    let stored: AppConfig = initial;
    configModule.loadConfig.mockImplementation(() => ({
      ok: true,
      value: stored,
    }));
    configModule.saveConfig.mockImplementation((config: AppConfig) => {
      stored = config;
      return { ok: true, value: undefined };
    });
    return configModule;
  };

  beforeEach((): void => {
    vi.clearAllMocks();
  });

  afterEach((): void => {
    vi.restoreAllMocks();
  });

  it("GET returns the username and hasListenBrainzToken but never the token", async () => {
    await withPersistedConfig({
      ...makeConfig(),
      listenBrainzUsername: "lb-user",
      listenBrainzToken: "super-secret-listenbrainz-token",
    });

    const server = makeServer();
    const response = await server.inject({ method: "GET", url: "/api/config" });

    expect(response.statusCode).toBe(200);
    const body = readJsonRecord(response.body);
    expect(body["listenBrainzUsername"]).toBe("lb-user");
    expect(body["hasListenBrainzToken"]).toBe(true);
    expect(body["listenBrainzToken"]).toBeUndefined();
    expect(response.body).not.toContain("super-secret-listenbrainz-token");
  });

  it("GET reports hasListenBrainzToken false when no token is stored", async () => {
    await withPersistedConfig(makeConfig());

    const server = makeServer();
    const response = await server.inject({ method: "GET", url: "/api/config" });

    const body = readJsonRecord(response.body);
    expect(body["hasListenBrainzToken"]).toBe(false);
    expect(body["listenBrainzUsername"]).toBeUndefined();
  });

  it("PUT persists username and token and responds without the token", async () => {
    const configModule = await withPersistedConfig(makeConfig());

    const server = makeServer();
    const putResponse = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: {
        listenBrainzUsername: "new-lb-user",
        listenBrainzToken: "fresh-listenbrainz-token",
      },
    });

    expect(putResponse.statusCode).toBe(200);
    expect(putResponse.body).not.toContain("fresh-listenbrainz-token");
    expect(configModule.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        listenBrainzUsername: "new-lb-user",
        listenBrainzToken: "fresh-listenbrainz-token",
      }),
    );
    const putBody = readJsonRecord(putResponse.body);
    expect(putBody["listenBrainzUsername"]).toBe("new-lb-user");
    expect(putBody["hasListenBrainzToken"]).toBe(true);

    const getResponse = await server.inject({
      method: "GET",
      url: "/api/config",
    });
    expect(readJsonRecord(getResponse.body)["hasListenBrainzToken"]).toBe(true);
  });

  it("PUT clears the token when an empty string is sent", async () => {
    await withPersistedConfig({
      ...makeConfig(),
      listenBrainzToken: "super-secret-listenbrainz-token",
    });

    const server = makeServer();
    await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { listenBrainzToken: "" },
    });
    const getResponse = await server.inject({
      method: "GET",
      url: "/api/config",
    });

    expect(readJsonRecord(getResponse.body)["hasListenBrainzToken"]).toBe(
      false,
    );
  });

  it.each([
    { listenBrainzUsername: 42 },
    { listenBrainzToken: 12345 },
    { listenBrainzToken: true },
  ])(
    "PUT rejects non-string listenBrainz field %o with 400",
    async (payload) => {
      const configModule = await withPersistedConfig(makeConfig());

      const server = makeServer();
      const response = await server.inject({
        method: "PUT",
        url: "/api/config",
        payload,
      });

      expect(response.statusCode).toBe(400);
      expect(readJsonRecord(response.body)["code"]).toBe("VALIDATION_ERROR");
      expect(configModule.saveConfig).not.toHaveBeenCalled();
    },
  );
});

describe("config core helpers", () => {
  it("masks secrets and preserves status fields", () => {
    const masked = maskConfig(makeConfig());

    expect(masked.hasFanartKey).toBe(true);
    expect(masked.language).toBe("en");
  });

  it("merges updates without overwriting untouched fields", () => {
    const merged = mergeConfigUpdate(makeConfig(), {
      playerId: "ff:ee:dd:cc:bb:aa",
      language: "de",
    });

    expect(merged.playerId).toBe("ff:ee:dd:cc:bb:aa");
    expect(merged.language).toBe("de");
    expect(merged.lmsHost).toBe("192.168.1.100");
  });
});
