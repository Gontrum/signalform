import { describe, expect, it } from "vitest";
import {
  listenBrainzCredentials,
  maskConfig,
  mergeConfigUpdate,
  normalizeLmsMacAddress,
} from "./service.js";
import type { AppConfig } from "../../../infrastructure/config/index.js";

const makeConfig = (): AppConfig => ({
  lmsHost: "192.168.1.100",
  lmsPort: 9000,
  playerId: "aa:bb:cc:dd:ee:ff",
  lastFmApiKey: "test-lastfm",
  fanartApiKey: "test-fanart",
  language: "en",
  users: [],
  personalRadioEnabled: false,
  scrobblingEnabled: false,
  personalRadioDiscovery: 50,
});

describe("maskConfig", () => {
  it("masks API keys into presence flags", () => {
    const result = maskConfig(makeConfig());

    expect(result.hasLastFmKey).toBe(true);
    expect(result.hasFanartKey).toBe(true);
    expect("lastFmApiKey" in result).toBe(false);
    expect("fanartApiKey" in result).toBe(false);
  });

  it("detects empty API keys as missing", () => {
    const result = maskConfig({
      ...makeConfig(),
      lastFmApiKey: "",
      fanartApiKey: " ",
    });

    expect(result.hasLastFmKey).toBe(false);
    expect(result.hasFanartKey).toBe(false);
  });

  it("exposes personalRadioEnabled, scrobblingEnabled, personalRadioDiscovery", () => {
    const result = maskConfig({
      ...makeConfig(),
      personalRadioEnabled: true,
      scrobblingEnabled: true,
      personalRadioDiscovery: 75,
    });

    expect(result.personalRadioEnabled).toBe(true);
    expect(result.scrobblingEnabled).toBe(true);
    expect(result.personalRadioDiscovery).toBe(75);
  });

  it("exposes lmsMacAddress as-is — a MAC is not a secret", () => {
    const result = maskConfig({
      ...makeConfig(),
      lmsMacAddress: "00:11:22:33:44:55",
    });

    expect(result.lmsMacAddress).toBe("00:11:22:33:44:55");
  });

  it("omits lmsMacAddress when not configured", () => {
    const result = maskConfig(makeConfig());

    expect("lmsMacAddress" in result).toBe(false);
  });

  it("reports hasLastFmSharedSecret true when the secret is set", () => {
    const result = maskConfig({
      ...makeConfig(),
      lastFmSharedSecret: "super-secret",
    });

    expect(result.hasLastFmSharedSecret).toBe(true);
  });

  it("reports hasLastFmSharedSecret false when the secret is unset", () => {
    const result = maskConfig(makeConfig());

    expect(result.hasLastFmSharedSecret).toBe(false);
  });

  it("reports hasLastFmSharedSecret false when the secret is whitespace-only", () => {
    const result = maskConfig({
      ...makeConfig(),
      lastFmSharedSecret: "   ",
    });

    expect(result.hasLastFmSharedSecret).toBe(false);
  });

  it("reports hasDiscogsToken true without leaking the token value", () => {
    const result = maskConfig({
      ...makeConfig(),
      discogsToken: "discogs-token-value",
    });

    expect(result.hasDiscogsToken).toBe(true);
    expect("discogsToken" in result).toBe(false);
    expect(JSON.stringify(result)).not.toContain("discogs-token-value");
  });

  it("reports hasDiscogsToken false when the token is unset", () => {
    const result = maskConfig(makeConfig());

    expect(result.hasDiscogsToken).toBe(false);
  });

  it("reports hasDiscogsToken false when the token is whitespace-only", () => {
    const result = maskConfig({
      ...makeConfig(),
      discogsToken: "   ",
    });

    expect(result.hasDiscogsToken).toBe(false);
  });

  it("does NOT expose lastFmSharedSecret or per-user fields", () => {
    const result = maskConfig({
      ...makeConfig(),
      lastFmSharedSecret: "super-secret",
      users: [
        {
          id: "user-1",
          name: "Alice",
          lastFmUsername: "alice_fm",
          lastFmSessionKey: "secret-session",
        },
      ],
    });

    expect("lastFmSharedSecret" in result).toBe(false);
    expect("lastFmUsername" in result).toBe(false);
    expect("lastFmSessionKey" in result).toBe(false);
    expect("hasLastFmSession" in result).toBe(false);
    expect("users" in result).toBe(false);
  });

  it("does NOT expose listenBrainzToken in any form", () => {
    const result = maskConfig({
      ...makeConfig(),
      listenBrainzUsername: "lb_user",
      listenBrainzToken: "lb-secret-token-123",
    });

    expect("listenBrainzToken" in result).toBe(false);
    expect(JSON.stringify(result)).not.toContain("lb-secret-token-123");
    expect(JSON.stringify(result)).not.toContain("listenBrainzToken");
  });

  it("exposes listenBrainzUsername as-is — a username is not a secret", () => {
    const result = maskConfig({
      ...makeConfig(),
      listenBrainzUsername: "lb_user",
    });

    expect(result.listenBrainzUsername).toBe("lb_user");
  });

  it("omits listenBrainzUsername when not configured", () => {
    const result = maskConfig(makeConfig());

    expect("listenBrainzUsername" in result).toBe(false);
  });

  it("reports hasListenBrainzToken true without leaking the token value", () => {
    const result = maskConfig({
      ...makeConfig(),
      listenBrainzToken: "lb-secret-token-123",
    });

    expect(result.hasListenBrainzToken).toBe(true);
    expect(JSON.stringify(result)).not.toContain("lb-secret-token-123");
  });

  it("reports hasListenBrainzToken false when the token is unset", () => {
    const result = maskConfig(makeConfig());

    expect(result.hasListenBrainzToken).toBe(false);
  });

  it("reports hasListenBrainzToken false when the token is whitespace-only", () => {
    const result = maskConfig({
      ...makeConfig(),
      listenBrainzToken: "   ",
    });

    expect(result.hasListenBrainzToken).toBe(false);
  });
});

describe("listenBrainzCredentials", () => {
  it("returns both values when set", () => {
    expect(
      listenBrainzCredentials({
        listenBrainzUsername: "alice",
        listenBrainzToken: "tok-123",
      }),
    ).toEqual({ username: "alice", token: "tok-123" });
  });

  it("trims surrounding whitespace from both values", () => {
    expect(
      listenBrainzCredentials({
        listenBrainzUsername: "  alice\t",
        listenBrainzToken: "\n tok-123 ",
      }),
    ).toEqual({ username: "alice", token: "tok-123" });
  });

  it("drops empty values", () => {
    const result = listenBrainzCredentials({
      listenBrainzUsername: "",
      listenBrainzToken: "",
    });
    expect(result).toEqual({});
    expect("username" in result).toBe(false);
    expect("token" in result).toBe(false);
  });

  it("drops whitespace-only values", () => {
    expect(
      listenBrainzCredentials({
        listenBrainzUsername: "   ",
        listenBrainzToken: " \t\n",
      }),
    ).toEqual({});
  });

  it("drops undefined values", () => {
    expect(listenBrainzCredentials({})).toEqual({});
  });

  it("keeps each field independent of the other", () => {
    expect(
      listenBrainzCredentials({
        listenBrainzUsername: " bob ",
        listenBrainzToken: "  ",
      }),
    ).toEqual({ username: "bob" });
    expect(listenBrainzCredentials({ listenBrainzToken: " tok-9 " })).toEqual({
      token: "tok-9",
    });
  });
});

describe("normalizeLmsMacAddress", () => {
  it("normalizes an empty string to null — a clear request", () => {
    expect(normalizeLmsMacAddress("")).toBeNull();
  });

  it("normalizes a whitespace-only string to null", () => {
    expect(normalizeLmsMacAddress("   ")).toBeNull();
  });

  it("passes a MAC address through unchanged", () => {
    expect(normalizeLmsMacAddress("00:11:22:33:44:55")).toBe(
      "00:11:22:33:44:55",
    );
  });

  it("passes null through unchanged", () => {
    expect(normalizeLmsMacAddress(null)).toBeNull();
  });

  it("passes undefined through unchanged", () => {
    expect(normalizeLmsMacAddress(undefined)).toBeUndefined();
  });
});

describe("mergeConfigUpdate", () => {
  it("merges partial updates without dropping existing values", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      playerId: "ff:ee:dd:cc:bb:aa",
      language: "de",
    });

    expect(result.playerId).toBe("ff:ee:dd:cc:bb:aa");
    expect(result.language).toBe("de");
    expect(result.lmsHost).toBe("192.168.1.100");
  });

  it("allows clearing API keys with empty strings", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      lastFmApiKey: "",
      fanartApiKey: "",
    });

    expect(result.lastFmApiKey).toBe("");
    expect(result.fanartApiKey).toBe("");
  });

  it("updates personalRadioDiscovery to 75", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      personalRadioDiscovery: 75,
    });

    expect(result.personalRadioDiscovery).toBe(75);
  });

  it("updates personalRadioEnabled and scrobblingEnabled", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      personalRadioEnabled: true,
      scrobblingEnabled: true,
    });

    expect(result.personalRadioEnabled).toBe(true);
    expect(result.scrobblingEnabled).toBe(true);
  });

  it("updates lastFmSharedSecret", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      lastFmSharedSecret: "newsecret",
    });

    expect(result.lastFmSharedSecret).toBe("newsecret");
  });

  it("preserves existing lastFmSharedSecret when not in update", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      lastFmSharedSecret: "existing-secret",
    };

    const result = mergeConfigUpdate(existing, { lmsHost: "10.0.0.1" });

    expect(result.lastFmSharedSecret).toBe("existing-secret");
  });

  it("sets discogsToken", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      discogsToken: "new-token",
    });

    expect(result.discogsToken).toBe("new-token");
  });

  it("overwrites an existing discogsToken", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      discogsToken: "old-token",
    };

    const result = mergeConfigUpdate(existing, { discogsToken: "new-token" });

    expect(result.discogsToken).toBe("new-token");
  });

  it("clears discogsToken with an empty string", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      discogsToken: "old-token",
    };

    const result = mergeConfigUpdate(existing, { discogsToken: "" });

    expect(result.discogsToken).toBe("");
  });

  it("preserves existing discogsToken when not in update", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      discogsToken: "existing-token",
    };

    const result = mergeConfigUpdate(existing, { lmsHost: "10.0.0.1" });

    expect(result.discogsToken).toBe("existing-token");
  });

  it("sets lmsMacAddress", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      lmsMacAddress: "00:11:22:33:44:55",
    });

    expect(result.lmsMacAddress).toBe("00:11:22:33:44:55");
  });

  it("clears lmsMacAddress with null", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      lmsMacAddress: "00:11:22:33:44:55",
    };

    const result = mergeConfigUpdate(existing, { lmsMacAddress: null });

    expect(result.lmsMacAddress).toBeUndefined();
  });

  it("preserves existing lmsMacAddress when absent from the update", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      lmsMacAddress: "00:11:22:33:44:55",
    };

    const result = mergeConfigUpdate(existing, { lmsHost: "10.0.0.1" });

    expect(result.lmsMacAddress).toBe("00:11:22:33:44:55");
  });

  it("carries over users unchanged — updates never touch users", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      users: [
        {
          id: "user-1",
          name: "Alice",
          lastFmUsername: "alice_fm",
          lastFmSessionKey: "session-key",
        },
        { id: "user-2", name: "Bob" },
      ],
    };

    const result = mergeConfigUpdate(existing, {
      lmsHost: "10.0.0.1",
      lastFmApiKey: "new-key",
    });

    expect(result.users).toBe(existing.users);
  });

  it("carries over listenBrainz credentials unchanged on an unrelated update", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      listenBrainzUsername: "lb_user",
      listenBrainzToken: "lb-secret-token-123",
    };

    const result = mergeConfigUpdate(existing, { language: "de" });

    expect(result.language).toBe("de");
    expect(result.listenBrainzUsername).toBe("lb_user");
    expect(result.listenBrainzToken).toBe("lb-secret-token-123");
  });

  it("sets listenBrainz credentials", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      listenBrainzUsername: "new_user",
      listenBrainzToken: "new-token",
    });

    expect(result.listenBrainzUsername).toBe("new_user");
    expect(result.listenBrainzToken).toBe("new-token");
  });

  it("overwrites existing listenBrainz credentials", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      listenBrainzUsername: "old_user",
      listenBrainzToken: "old-token",
    };

    const result = mergeConfigUpdate(existing, {
      listenBrainzUsername: "new_user",
      listenBrainzToken: "new-token",
    });

    expect(result.listenBrainzUsername).toBe("new_user");
    expect(result.listenBrainzToken).toBe("new-token");
  });

  it("updates listenBrainzUsername alone without touching the token", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      listenBrainzUsername: "old_user",
      listenBrainzToken: "kept-token",
    };

    const result = mergeConfigUpdate(existing, {
      listenBrainzUsername: "new_user",
    });

    expect(result.listenBrainzUsername).toBe("new_user");
    expect(result.listenBrainzToken).toBe("kept-token");
  });

  it("clears listenBrainz credentials with empty strings", () => {
    const existing: AppConfig = {
      ...makeConfig(),
      listenBrainzUsername: "old_user",
      listenBrainzToken: "old-token",
    };

    const result = mergeConfigUpdate(existing, {
      listenBrainzUsername: "",
      listenBrainzToken: "",
    });

    expect(result.listenBrainzUsername).toBe("");
    expect(result.listenBrainzToken).toBe("");
  });

  it("leaves listenBrainz credentials absent when not configured", () => {
    const result = mergeConfigUpdate(makeConfig(), { language: "de" });

    expect(result.listenBrainzUsername).toBeUndefined();
    expect(result.listenBrainzToken).toBeUndefined();
  });
});
