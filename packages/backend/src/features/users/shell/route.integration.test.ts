import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { err } from "@signalform/shared";
import {
  loadConfig,
  saveConfig,
} from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/index.js";
import { createUsersRoute } from "./route.js";
import {
  getActiveListenerId,
  registerActiveListenerClaim,
  resetActiveListener,
  setActiveListenerId,
} from "./active-listener.js";
import { ALICE, BOB, INNA, makeUsersConfig } from "./test-fixtures.js";

type ConfigModule = typeof import("../../../infrastructure/config/index.js");

vi.mock("../../../infrastructure/config/index.js", () => ({
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
}));

const actualConfig = await vi.importActual<ConfigModule>(
  "../../../infrastructure/config/index.js",
);

let configPath = "";

const TOKENS = ["alice-token", "bob-token", "global-token"];

const writeConfig = (config: AppConfig): void => {
  fs.writeFileSync(configPath, JSON.stringify(config));
};

const storedUsers = (): unknown => {
  const parsed: unknown = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  return typeof parsed === "object" && parsed !== null && "users" in parsed
    ? parsed.users
    : undefined;
};

const expectNoToken = (body: string): void => {
  TOKENS.forEach((token) => expect(body).not.toContain(token));
  expect(body).not.toContain("listenBrainzToken");
};

const makeServer = (): FastifyInstance => {
  const server = Fastify({ logger: false });
  createUsersRoute(server);
  return server;
};

let tmpDir = "";

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "signalform-users-"));
  configPath = path.join(tmpDir, "config.json");
  vi.mocked(loadConfig).mockImplementation(() =>
    actualConfig.loadConfig(configPath),
  );
  vi.mocked(saveConfig).mockImplementation((config: AppConfig) =>
    actualConfig.saveConfig(config, configPath),
  );
  resetActiveListener();
  writeConfig(makeUsersConfig([ALICE, BOB, INNA]));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("GET /api/users", () => {
  it("returns masked users without tokens and without activeListenerId when unset", async () => {
    const response = await makeServer().inject({
      method: "GET",
      url: "/api/users",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      users: [
        {
          id: "u-alice",
          name: "Alice",
          listenBrainzUsername: "alice-lb",
          hasListenBrainzToken: true,
        },
        {
          id: "u-bob",
          name: "Bob",
          listenBrainzUsername: "bob-lb",
          hasListenBrainzToken: true,
        },
        { id: "u-inna", name: "Inna", hasListenBrainzToken: false },
      ],
    });
    expectNoToken(response.body);
  });

  it("includes activeListenerId when set", async () => {
    setActiveListenerId("u-bob");

    const response = await makeServer().inject({
      method: "GET",
      url: "/api/users",
    });

    expect(response.json()).toMatchObject({ activeListenerId: "u-bob" });
  });

  it("returns an activeListenerId that no longer matches a user unchanged", async () => {
    setActiveListenerId("u-gone");

    const response = await makeServer().inject({
      method: "GET",
      url: "/api/users",
    });

    expect(response.json()).toMatchObject({ activeListenerId: "u-gone" });
  });

  it("returns an empty list when the config has no users", async () => {
    writeConfig(makeUsersConfig([], { users: undefined }));

    const response = await makeServer().inject({
      method: "GET",
      url: "/api/users",
    });

    expect(response.json()).toEqual({ users: [] });
  });

  it("returns 500 when the config cannot be loaded", async () => {
    vi.mocked(loadConfig).mockReturnValue(
      err({ type: "READ_ERROR", message: "boom" }),
    );

    const response = await makeServer().inject({
      method: "GET",
      url: "/api/users",
    });

    expect(response.statusCode).toBe(500);
  });
});

describe("POST /api/users", () => {
  it("adds a user with a generated id, persists it and keeps the others' credentials", async () => {
    const response = await makeServer().inject({
      method: "POST",
      url: "/api/users",
      payload: { name: "  Carol  " },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json<{
      readonly id: string;
      readonly name: string;
    }>();
    expect(body.name).toBe("Carol");
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(storedUsers()).toEqual([
      ALICE,
      BOB,
      INNA,
      { id: body.id, name: "Carol" },
    ]);
    expectNoToken(response.body);
  });

  it.each([{}, { name: 42 }, ["x"]])(
    "returns 400 for invalid body %j",
    async (payload) => {
      const response = await makeServer().inject({
        method: "POST",
        url: "/api/users",
        payload,
      });

      expect(response.statusCode).toBe(400);
      expect(storedUsers()).toEqual([ALICE, BOB, INNA]);
    },
  );

  it("accepts a name of exactly 64 characters", async () => {
    const response = await makeServer().inject({
      method: "POST",
      url: "/api/users",
      payload: { name: "a".repeat(64) },
    });

    expect(response.statusCode).toBe(201);
  });

  it("measures the 64-character limit after trimming surrounding spaces", async () => {
    const name = "a".repeat(64);
    const response = await makeServer().inject({
      method: "POST",
      url: "/api/users",
      payload: { name: `  ${name}  ` },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ name });
    expect(storedUsers()).toEqual([
      ALICE,
      BOB,
      INNA,
      { id: expect.any(String), name },
    ]);
  });

  it("returns 400 for a name longer than 64 characters without persisting it", async () => {
    const response = await makeServer().inject({
      method: "POST",
      url: "/api/users",
      payload: { name: "a".repeat(65) },
    });

    expect(response.statusCode).toBe(400);
    expect(storedUsers()).toEqual([ALICE, BOB, INNA]);
  });

  it("returns 400 for a blank name", async () => {
    const response = await makeServer().inject({
      method: "POST",
      url: "/api/users",
      payload: { name: "   " },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "User name must not be empty" });
  });

  it("returns 500 when the config cannot be saved", async () => {
    vi.mocked(saveConfig).mockReturnValue(
      err({ type: "WRITE_ERROR", message: "disk full" }),
    );

    const response = await makeServer().inject({
      method: "POST",
      url: "/api/users",
      payload: { name: "Carol" },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: "Failed to save configuration" });
  });
});

describe("PUT /api/users/:id", () => {
  it("renames the user and keeps its credentials", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-alice",
      payload: { name: "Alicia" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: "u-alice", name: "Alicia" });
    expect(storedUsers()).toEqual([{ ...ALICE, name: "Alicia" }, BOB, INNA]);
  });

  it("returns 404 for an unknown id", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/ghost",
      payload: { name: "Ghost" },
    });

    expect(response.statusCode).toBe(404);
  });

  it("returns 400 for an invalid body", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-alice",
      payload: { nombre: "x" },
    });

    expect(response.statusCode).toBe(400);
  });

  it("accepts a rename of 64 characters plus surrounding spaces and stores it trimmed", async () => {
    const name = "b".repeat(64);
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-alice",
      payload: { name: ` ${name}   ` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: "u-alice", name });
    expect(storedUsers()).toEqual([{ ...ALICE, name }, BOB, INNA]);
  });

  it("returns 400 for a name longer than 64 characters and keeps the old name", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-alice",
      payload: { name: "a".repeat(65) },
    });

    expect(response.statusCode).toBe(400);
    expect(storedUsers()).toEqual([ALICE, BOB, INNA]);
  });
});

describe("PUT /api/users/:id/listenbrainz", () => {
  it("sets username and token, persists them and answers with the masked user", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-inna/listenbrainz",
      payload: { username: " inna-lb ", token: "inna-secret" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: "u-inna",
      name: "Inna",
      listenBrainzUsername: "inna-lb",
      hasListenBrainzToken: true,
    });
    expect(response.body).not.toContain("inna-secret");
    expect(storedUsers()).toEqual([
      ALICE,
      BOB,
      {
        id: "u-inna",
        name: "Inna",
        listenBrainzUsername: "inna-lb",
        listenBrainzToken: "inna-secret",
      },
    ]);
  });

  it("keeps the token when only the username is sent", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-alice/listenbrainz",
      payload: { username: "alice-new" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: "u-alice",
      name: "Alice",
      listenBrainzUsername: "alice-new",
      hasListenBrainzToken: true,
    });
    expectNoToken(response.body);
    expect(storedUsers()).toEqual([
      { ...ALICE, listenBrainzUsername: "alice-new" },
      BOB,
      INNA,
    ]);
  });

  it("clears the token when a blank token is sent", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-bob/listenbrainz",
      payload: { token: "" },
    });

    expect(response.json()).toEqual({
      id: "u-bob",
      name: "Bob",
      listenBrainzUsername: "bob-lb",
      hasListenBrainzToken: false,
    });
    expect(storedUsers()).toEqual([
      ALICE,
      { id: "u-bob", name: "Bob", listenBrainzUsername: "bob-lb" },
      INNA,
    ]);
  });

  it("returns 404 for an unknown id", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/ghost/listenbrainz",
      payload: { username: "x" },
    });

    expect(response.statusCode).toBe(404);
    expect(storedUsers()).toEqual([ALICE, BOB, INNA]);
  });

  it.each([{ username: 1 }, { token: null }, { extra: "x" }, ["x"]])(
    "returns 400 for invalid body %j",
    async (payload) => {
      const response = await makeServer().inject({
        method: "PUT",
        url: "/api/users/u-alice/listenbrainz",
        payload,
      });

      expect(response.statusCode).toBe(400);
      expect(storedUsers()).toEqual([ALICE, BOB, INNA]);
    },
  );

  it("returns 500 when the config cannot be saved", async () => {
    vi.mocked(saveConfig).mockReturnValue(
      err({ type: "WRITE_ERROR", message: "disk full" }),
    );

    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/u-alice/listenbrainz",
      payload: { token: "new" },
    });

    expect(response.statusCode).toBe(500);
  });
});

describe("DELETE /api/users/:id", () => {
  it("removes the user and clears it as active listener", async () => {
    setActiveListenerId("u-bob");

    const response = await makeServer().inject({
      method: "DELETE",
      url: "/api/users/u-bob",
    });

    expect(response.statusCode).toBe(204);
    expect(storedUsers()).toEqual([ALICE, INNA]);
    expect(getActiveListenerId()).toBeUndefined();
  });

  it("keeps another active listener", async () => {
    setActiveListenerId("u-alice");

    await makeServer().inject({ method: "DELETE", url: "/api/users/u-bob" });

    expect(getActiveListenerId()).toBe("u-alice");
  });

  it("returns 404 for an unknown id", async () => {
    const response = await makeServer().inject({
      method: "DELETE",
      url: "/api/users/ghost",
    });

    expect(response.statusCode).toBe(404);
  });
});

describe("PUT /api/users/active", () => {
  it("sets the active listener", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/active",
      payload: { userId: "u-inna" },
    });

    expect(response.statusCode).toBe(204);
    expect(getActiveListenerId()).toBe("u-inna");
  });

  it("returns 400 for an unknown user", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/active",
      payload: { userId: "ghost" },
    });

    expect(response.statusCode).toBe(400);
    expect(getActiveListenerId()).toBeUndefined();
  });

  it("returns 400 for an invalid body", async () => {
    const response = await makeServer().inject({
      method: "PUT",
      url: "/api/users/active",
      payload: { userId: "" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Invalid request body" });
  });
});

describe("active listener claim", () => {
  const flush = (): Promise<void> =>
    new Promise((resolve) => setImmediate(resolve));

  const makeClaimServer = (status: number): FastifyInstance => {
    const server = Fastify({ logger: false });
    registerActiveListenerClaim(server);
    server.post("/api/playback/play", async (_request, reply) =>
      reply.code(status).send({}),
    );
    server.post("/api/queue/insert-and-play", async (_request, reply) =>
      reply.code(status).send({}),
    );
    server.post("/api/search", async (_request, reply) => reply.send({}));
    return server;
  };

  it.each(["/api/playback/play", "/api/queue/insert-and-play"])(
    "claims the listener slot for the requesting user on a successful POST %s",
    async (url) => {
      const server = makeClaimServer(200);

      await server.inject({
        method: "POST",
        url,
        headers: { "x-signalform-user": "u-bob" },
      });
      await flush();

      expect(getActiveListenerId()).toBe("u-bob");
    },
  );

  it("ignores failed requests, unknown users and non-playback paths", async () => {
    const failing = makeClaimServer(500);
    await failing.inject({
      method: "POST",
      url: "/api/playback/play",
      headers: { "x-signalform-user": "u-bob" },
    });
    const ok = makeClaimServer(200);
    await ok.inject({
      method: "POST",
      url: "/api/playback/play",
      headers: { "x-signalform-user": "ghost" },
    });
    await ok.inject({
      method: "POST",
      url: "/api/search",
      headers: { "x-signalform-user": "u-alice" },
    });
    await flush();

    expect(getActiveListenerId()).toBeUndefined();
  });
});
