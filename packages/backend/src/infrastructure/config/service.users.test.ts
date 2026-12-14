import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig, saveConfig, type AppConfig } from "./service.js";

const baseConfig: AppConfig = {
  lmsHost: "192.168.1.100",
  lmsPort: 9000,
  playerId: "aa:bb:cc:dd:ee:ff",
  fanartApiKey: "fanart",
  language: "en",
  personalRadioEnabled: false,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
};

describe("ConfigService users", () => {
  let tmpDir = "";
  const configPath = (): string => path.join(tmpDir, "config.json");

  beforeEach((): void => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "signalform-users-"));
  });

  afterEach((): void => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const writeRaw = (record: Readonly<Record<string, unknown>>): void => {
    fs.writeFileSync(
      configPath(),
      JSON.stringify({ ...baseConfig, ...record }),
    );
  };

  it("round-trips users with their ListenBrainz credentials", () => {
    const users = [
      {
        id: "u1",
        name: "David",
        listenBrainzUsername: "david-lb",
        listenBrainzToken: "token-a",
      },
      { id: "u2", name: "Inna" },
    ];

    const saved = saveConfig({ ...baseConfig, users }, configPath());
    expect(saved.ok).toBe(true);

    const loaded = loadConfig(configPath());
    expect(loaded.ok && loaded.value.users).toEqual(users);
  });

  it("leaves users undefined when the file has no users field", () => {
    writeRaw({});

    const loaded = loadConfig(configPath());
    expect(loaded.ok).toBe(true);
    expect(loaded.ok && loaded.value.users).toBeUndefined();
  });

  it("keeps users from a legacy file but drops their last.fm fields", () => {
    writeRaw({
      users: [
        {
          id: "u1",
          name: "David",
          lastFmUsername: "david-fm",
          lastFmSessionKey: "session-key",
        },
        {
          id: "c9e43633",
          name: "Inna",
          lastFmUsername: "inna-fm",
        },
      ],
    });

    const loaded = loadConfig(configPath());
    expect(loaded.ok && loaded.value.users).toEqual([
      { id: "u1", name: "David" },
      { id: "c9e43633", name: "Inna" },
    ]);
  });

  it("skips malformed user entries and blank credentials", () => {
    writeRaw({
      users: [
        "not-an-object",
        null,
        { id: "", name: "No id" },
        { id: "u-no-name" },
        { id: "u3", name: "   " },
        { id: 7, name: "Numeric id" },
        {
          id: "u4",
          name: "Valid",
          listenBrainzUsername: "  ",
          listenBrainzToken: 42,
        },
        { id: "u5", name: "Other", listenBrainzUsername: "other-lb" },
      ],
    });

    const loaded = loadConfig(configPath());
    expect(loaded.ok && loaded.value.users).toEqual([
      { id: "u4", name: "Valid" },
      { id: "u5", name: "Other", listenBrainzUsername: "other-lb" },
    ]);
  });

  it("treats a non-array users field as absent", () => {
    writeRaw({ users: { id: "u1", name: "David" } });

    const loaded = loadConfig(configPath());
    expect(loaded.ok).toBe(true);
    expect(loaded.ok && loaded.value.users).toBeUndefined();
  });
});
