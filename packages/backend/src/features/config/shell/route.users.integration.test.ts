import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadConfig,
  saveConfig,
} from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/index.js";
import { createConfigRoute } from "./route.js";

type ConfigModule = typeof import("../../../infrastructure/config/index.js");

vi.mock("../../../infrastructure/config/index.js", async (importOriginal) => ({
  ...(await importOriginal<ConfigModule>()),
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
}));

const actualConfig = await vi.importActual<ConfigModule>(
  "../../../infrastructure/config/index.js",
);

let configPath = "";

const users = [
  {
    id: "u1",
    name: "David",
    listenBrainzUsername: "david-lb",
    listenBrainzToken: "token-a",
  },
  { id: "u2", name: "Inna" },
];

const isRecord = (
  value: unknown,
): value is { readonly [key: string]: unknown } =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readFile = (): { readonly [key: string]: unknown } => {
  const parsed: unknown = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  return isRecord(parsed) ? parsed : {};
};

describe("PUT /api/config keeps user profiles", () => {
  let tmpDir = "";

  beforeEach((): void => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "signalform-cfg-"));
    configPath = path.join(tmpDir, "config.json");
    vi.mocked(loadConfig).mockImplementation(() =>
      actualConfig.loadConfig(configPath),
    );
    vi.mocked(saveConfig).mockImplementation((config: AppConfig) =>
      actualConfig.saveConfig(config, configPath),
    );
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        lmsHost: "192.168.1.100",
        lmsPort: 9000,
        playerId: "aa:bb:cc:dd:ee:ff",
        fanartApiKey: "fanart",
        language: "en",
        personalRadioEnabled: false,
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
        users,
      }),
    );
  });

  afterEach((): void => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("writes the existing users back to the file on an unrelated settings save", async () => {
    const server = Fastify({ logger: false });
    createConfigRoute(server);

    const response = await server.inject({
      method: "PUT",
      url: "/api/config",
      payload: { language: "de", listenBrainzUsername: "global-lb" },
    });

    expect(response.statusCode).toBe(200);
    const file = readFile();
    expect(file["language"]).toBe("de");
    expect(file["listenBrainzUsername"]).toBe("global-lb");
    expect(file["users"]).toEqual(users);
    expect(response.body).not.toContain("token-a");
    expect(response.body).not.toContain("users");
    await server.close();
  });
});
