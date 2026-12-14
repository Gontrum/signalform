import { describe, expect, it } from "vitest";
import {
  addUser,
  findUserById,
  maskUser,
  maskUsers,
  removeUser,
  renameUser,
  resolveActiveUser,
  resolveRequestUser,
  setUserListenBrainzCredentials,
  shouldClaimListener,
  type UserProfile,
} from "./service.js";

const alice: UserProfile = {
  id: "user-alice",
  name: "Alice",
  listenBrainzUsername: "alice_lb",
  listenBrainzToken: "alice-secret-token",
};

const bob: UserProfile = {
  id: "user-bob",
  name: "Bob",
};

describe("resolveRequestUser", () => {
  it("resolves the user matching the header value", () => {
    expect(resolveRequestUser([alice, bob], "user-bob")).toBe(bob);
  });

  it("falls back to the only user when no header is present", () => {
    expect(resolveRequestUser([alice], undefined)).toBe(alice);
  });

  it("returns undefined for an unknown header with multiple users", () => {
    expect(resolveRequestUser([alice, bob], "user-unknown")).toBeUndefined();
  });

  it("returns undefined without a header when multiple users exist", () => {
    expect(resolveRequestUser([alice, bob], undefined)).toBeUndefined();
  });

  it("returns undefined for an empty user list", () => {
    expect(resolveRequestUser([], undefined)).toBeUndefined();
    expect(resolveRequestUser([], "user-alice")).toBeUndefined();
  });
});

describe("resolveActiveUser", () => {
  it("resolves the user matching the active id", () => {
    expect(resolveActiveUser([alice, bob], "user-bob")).toBe(bob);
  });

  it("falls back to the only user when the id does not match", () => {
    expect(resolveActiveUser([bob], "user-unknown")).toBe(bob);
  });

  it("falls back to the only user when no id is given", () => {
    expect(resolveActiveUser([bob], undefined)).toBe(bob);
  });

  it("returns undefined for an unknown id with multiple users", () => {
    expect(resolveActiveUser([alice, bob], "user-unknown")).toBeUndefined();
  });

  it("returns undefined without an id when multiple users exist", () => {
    expect(resolveActiveUser([alice, bob], undefined)).toBeUndefined();
  });

  it("returns undefined for an empty user list", () => {
    expect(resolveActiveUser([], undefined)).toBeUndefined();
    expect(resolveActiveUser([], "user-alice")).toBeUndefined();
  });
});

describe("addUser", () => {
  it("appends a new user with the given id and trimmed name", () => {
    const result = addUser([alice], "  Carol  ", "user-carol");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual([
        alice,
        { id: "user-carol", name: "Carol" },
      ]);
    }
  });

  it("rejects an empty name", () => {
    const result = addUser([], "   ", "user-carol");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe("INVALID_NAME");
    }
  });
});

describe("renameUser", () => {
  it("renames the matching user with a trimmed name", () => {
    const result = renameUser([alice, bob], "user-bob", "  Robert ");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual([alice, { id: "user-bob", name: "Robert" }]);
    }
  });

  it("rejects an unknown user id", () => {
    const result = renameUser([alice], "user-unknown", "Robert");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe("USER_NOT_FOUND");
    }
  });

  it("rejects an empty name", () => {
    const result = renameUser([alice], "user-alice", "  ");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe("INVALID_NAME");
    }
  });
});

describe("removeUser", () => {
  it("removes the matching user", () => {
    const result = removeUser([alice, bob], "user-alice");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual([bob]);
    }
  });

  it("rejects an unknown user id", () => {
    const result = removeUser([alice], "user-unknown");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe("USER_NOT_FOUND");
    }
  });
});

describe("setUserListenBrainzCredentials", () => {
  it("sets trimmed username and token on the matching user only", () => {
    const result = setUserListenBrainzCredentials([alice, bob], "user-bob", {
      username: "  bob_lb ",
      token: " bob-token\n",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual([
        alice,
        {
          id: "user-bob",
          name: "Bob",
          listenBrainzUsername: "bob_lb",
          listenBrainzToken: "bob-token",
        },
      ]);
      expect(result.value[0]).toBe(alice);
    }
  });

  it("keeps the existing token when token is undefined", () => {
    const result = setUserListenBrainzCredentials([alice], "user-alice", {
      username: "alice_new",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[0]).toEqual({
        id: "user-alice",
        name: "Alice",
        listenBrainzUsername: "alice_new",
        listenBrainzToken: "alice-secret-token",
      });
    }
  });

  it("keeps the existing username when username is undefined", () => {
    const result = setUserListenBrainzCredentials([alice], "user-alice", {
      token: "rotated-token",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[0]?.listenBrainzUsername).toBe("alice_lb");
      expect(result.value[0]?.listenBrainzToken).toBe("rotated-token");
    }
  });

  it("clears both fields for blank strings", () => {
    const result = setUserListenBrainzCredentials([alice], "user-alice", {
      username: "   ",
      token: "",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[0]).toEqual({ id: "user-alice", name: "Alice" });
      expect(
        result.value[0] !== undefined && "listenBrainzToken" in result.value[0],
      ).toBe(false);
      expect(
        result.value[0] !== undefined &&
          "listenBrainzUsername" in result.value[0],
      ).toBe(false);
    }
  });

  it("leaves the user unchanged for an empty update", () => {
    const result = setUserListenBrainzCredentials([alice], "user-alice", {});

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[0]).toEqual(alice);
    }
  });

  it("rejects an unknown user id", () => {
    const result = setUserListenBrainzCredentials([alice], "user-unknown", {
      username: "x",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe("USER_NOT_FOUND");
    }
  });
});

describe("maskUser", () => {
  it("never exposes the token and reports hasListenBrainzToken", () => {
    const masked = maskUser(alice);

    expect(masked).toEqual({
      id: "user-alice",
      name: "Alice",
      listenBrainzUsername: "alice_lb",
      hasListenBrainzToken: true,
    });
    expect(JSON.stringify(masked)).not.toContain("alice-secret-token");
    expect("listenBrainzToken" in masked).toBe(false);
  });

  it("reports no token for a user without credentials", () => {
    const masked = maskUser(bob);

    expect(masked).toEqual({
      id: "user-bob",
      name: "Bob",
      hasListenBrainzToken: false,
    });
    expect("listenBrainzUsername" in masked).toBe(false);
  });

  it("treats a whitespace-only token as no token", () => {
    expect(
      maskUser({ ...bob, listenBrainzToken: "   " }).hasListenBrainzToken,
    ).toBe(false);
  });
});

describe("maskUsers", () => {
  it("masks every user and never contains a token", () => {
    const result = maskUsers([alice, bob]);

    expect(result).toEqual([maskUser(alice), maskUser(bob)]);
    expect(JSON.stringify(result)).not.toContain("alice-secret-token");
  });
});

describe("findUserById", () => {
  it("returns the user with the matching id", () => {
    expect(findUserById([alice, bob], "user-bob")).toBe(bob);
  });

  it("returns undefined for an unknown id", () => {
    expect(findUserById([alice, bob], "user-unknown")).toBeUndefined();
  });

  it("returns undefined for an empty user list", () => {
    expect(findUserById([], "user-alice")).toBeUndefined();
  });
});

describe("shouldClaimListener", () => {
  const claimPaths: readonly string[] = [
    "/api/playback/play",
    "/api/queue/jump",
  ];

  const claimInput = {
    method: "POST",
    statusCode: 200,
    path: "/api/playback/play",
    headerValue: "user-alice",
    users: [alice, bob],
    claimPaths,
  };

  it("claims for a successful POST to a claim path by a known user", () => {
    expect(shouldClaimListener(claimInput)).toBe("user-alice");
  });

  it("strips a query string before matching the path", () => {
    expect(
      shouldClaimListener({ ...claimInput, path: "/api/queue/jump?index=3" }),
    ).toBe("user-alice");
  });

  it("does not claim for non-POST methods", () => {
    expect(shouldClaimListener({ ...claimInput, method: "GET" })).toBe(
      undefined,
    );
    expect(shouldClaimListener({ ...claimInput, method: "PUT" })).toBe(
      undefined,
    );
  });

  it("does not claim for 4xx or 5xx responses", () => {
    expect(shouldClaimListener({ ...claimInput, statusCode: 400 })).toBe(
      undefined,
    );
    expect(shouldClaimListener({ ...claimInput, statusCode: 500 })).toBe(
      undefined,
    );
  });

  it("does not claim for a path outside the claim paths", () => {
    expect(
      shouldClaimListener({ ...claimInput, path: "/api/playback/pause" }),
    ).toBe(undefined);
  });

  it("does not claim for an unknown user id", () => {
    expect(
      shouldClaimListener({ ...claimInput, headerValue: "user-unknown" }),
    ).toBe(undefined);
  });

  it("does not claim when the header is missing", () => {
    expect(shouldClaimListener({ ...claimInput, headerValue: undefined })).toBe(
      undefined,
    );
  });
});
