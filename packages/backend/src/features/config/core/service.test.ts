import { describe, expect, it } from "vitest";
import {
  effectiveListenBrainzCredentials,
  listenBrainzCredentials,
  maskConfig,
  mergeConfigUpdate,
  normalizeLmsMacAddress,
} from "./service.js";
import type { AppConfig } from "../../../infrastructure/config/index.js";
import type { UserProfile } from "../../users/core/service.js";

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

describe("maskConfig", () => {
  it("masks API keys into presence flags", () => {
    const result = maskConfig(makeConfig());

    expect(result.hasFanartKey).toBe(true);
    expect("fanartApiKey" in result).toBe(false);
  });

  it("detects empty API keys as missing", () => {
    const result = maskConfig({
      ...makeConfig(),
      fanartApiKey: " ",
    });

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

  it("exposes only the public field set", () => {
    expect(Object.keys(maskConfig(makeConfig())).sort()).toEqual([
      "configuredAt",
      "hasDiscogsToken",
      "hasFanartKey",
      "hasListenBrainzToken",
      "isConfigured",
      "language",
      "lmsHost",
      "lmsPort",
      "personalRadioDiscovery",
      "personalRadioEnabled",
      "playerId",
      "scrobblingEnabled",
    ]);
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

  it("allows clearing the fanart API key with an empty string", () => {
    const result = mergeConfigUpdate(makeConfig(), {
      fanartApiKey: "",
    });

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

  it("carries users through untouched", () => {
    const users: readonly UserProfile[] = [
      { id: "u1", name: "David", listenBrainzToken: "david-token" },
      { id: "u2", name: "Inna" },
    ];

    const result = mergeConfigUpdate(
      { ...makeConfig(), users },
      { listenBrainzUsername: "global", language: "de" },
    );

    expect(result.users).toBe(users);
    expect(result.listenBrainzUsername).toBe("global");
  });

  it("does not add users when the existing config has none", () => {
    const result = mergeConfigUpdate(makeConfig(), { language: "de" });

    expect("users" in result).toBe(false);
  });
});

describe("effectiveListenBrainzCredentials", () => {
  const global = {
    listenBrainzUsername: "global_user",
    listenBrainzToken: "global-token",
  };
  const withCreds: UserProfile = {
    id: "u1",
    name: "David",
    listenBrainzUsername: " david_lb ",
    listenBrainzToken: " david-token ",
  };
  const withoutCreds: UserProfile = { id: "u2", name: "Inna" };
  const blankCreds: UserProfile = {
    id: "u3",
    name: "Blank",
    listenBrainzUsername: "  ",
    listenBrainzToken: "",
  };

  it("uses the global account when there are no profiles", () => {
    expect(effectiveListenBrainzCredentials(global, undefined)).toEqual({
      username: "global_user",
      token: "global-token",
    });
    expect(
      effectiveListenBrainzCredentials({ ...global, users: [] }, undefined),
    ).toEqual({ username: "global_user", token: "global-token" });
  });

  it("uses the global account for the only profile without own credentials", () => {
    expect(
      effectiveListenBrainzCredentials(
        { ...global, users: [withoutCreds] },
        withoutCreds,
      ),
    ).toEqual({ username: "global_user", token: "global-token" });
  });

  it("treats blank own credentials as none", () => {
    expect(
      effectiveListenBrainzCredentials(
        { ...global, users: [blankCreds] },
        blankCreds,
      ),
    ).toEqual({ username: "global_user", token: "global-token" });
    expect(
      effectiveListenBrainzCredentials(
        { ...global, users: [blankCreds, withoutCreds] },
        blankCreds,
      ),
    ).toEqual({});
  });

  it("uses the own trimmed credentials of the only profile", () => {
    expect(
      effectiveListenBrainzCredentials(
        { ...global, users: [withCreds] },
        withCreds,
      ),
    ).toEqual({ username: "david_lb", token: "david-token" });
  });

  it("uses only the own credentials with two profiles", () => {
    const result = effectiveListenBrainzCredentials(
      { ...global, users: [withCreds, withoutCreds] },
      withCreds,
    );

    expect(result).toEqual({ username: "david_lb", token: "david-token" });
    expect(JSON.stringify(result)).not.toContain("global");
  });

  it("returns no account for a profile without credentials when two exist", () => {
    const result = effectiveListenBrainzCredentials(
      { ...global, users: [withCreds, withoutCreds] },
      withoutCreds,
    );

    expect(result).toEqual({});
    expect("token" in result).toBe(false);
    expect("username" in result).toBe(false);
  });

  it("returns no account for an unresolved user when two profiles exist", () => {
    expect(
      effectiveListenBrainzCredentials(
        { ...global, users: [withCreds, withoutCreds] },
        undefined,
      ),
    ).toEqual({});
  });

  it("never mixes an own username with the global token", () => {
    const usernameOnly: UserProfile = {
      id: "u4",
      name: "Solo",
      listenBrainzUsername: "solo_lb",
    };

    const single = effectiveListenBrainzCredentials(
      { ...global, users: [usernameOnly] },
      usernameOnly,
    );
    const multi = effectiveListenBrainzCredentials(
      { ...global, users: [usernameOnly, withoutCreds] },
      usernameOnly,
    );

    expect(single).toEqual({ username: "solo_lb" });
    expect(single.token).toBeUndefined();
    expect(multi).toEqual({ username: "solo_lb" });
    expect(multi.token).toBeUndefined();
  });

  it("never mixes an own token with the global username", () => {
    const tokenOnly: UserProfile = {
      id: "u5",
      name: "Tok",
      listenBrainzToken: "tok-only",
    };

    const result = effectiveListenBrainzCredentials(
      { ...global, users: [tokenOnly] },
      tokenOnly,
    );

    expect(result).toEqual({ token: "tok-only" });
    expect(result.username).toBeUndefined();
  });
});
