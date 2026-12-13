import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok, err } from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import { createHealthRoute } from "./route.js";

const TEST_LMS_CONFIG = {
  host: "localhost",
  port: 9000,
  playerId: "test-player-id",
  timeout: 1000,
  retryBaseDelayMs: 0,
} as const;

type MockLmsClient = LmsClient & {
  readonly getCurrentTime: ReturnType<
    typeof vi.fn<LmsClient["getCurrentTime"]>
  >;
};

const createMockLmsClient = (): MockLmsClient => ({
  ...createLmsClient(TEST_LMS_CONFIG),
  getCurrentTime: vi.fn<LmsClient["getCurrentTime"]>().mockResolvedValue(ok(0)),
});

describe("GET /health", () => {
  let server: FastifyInstance;
  let mockLmsClient: MockLmsClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockLmsClient = createMockLmsClient();
    server = Fastify();
    createHealthRoute(server, mockLmsClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("returns 200 healthy when the LMS probe succeeds", async () => {
    mockLmsClient.getCurrentTime.mockResolvedValue(ok(42));

    const response = await server.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toEqual({
      status: "healthy",
      dependencies: { lms: "connected" },
    });
    expect(body).not.toHaveProperty("httpStatus");
  });

  it("returns 503 unhealthy when the LMS probe fails", async () => {
    mockLmsClient.getCurrentTime.mockResolvedValue(
      err({ type: "NetworkError", message: "connection refused" }),
    );

    const response = await server.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(503);
    expect(JSON.parse(response.body)).toEqual({
      status: "unhealthy",
      dependencies: { lms: "disconnected" },
    });
  });
});
