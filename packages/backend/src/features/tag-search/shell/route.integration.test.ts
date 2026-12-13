import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { ok, err } from "@signalform/shared";
import { createTagSearchRoute } from "./route.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import type {
  DiscoveryClient,
  TagSearchResult,
} from "../../../adapters/discovery-client/index.js";

type MockDiscoveryClient = DiscoveryClient & {
  readonly searchTags: ReturnType<typeof vi.fn<DiscoveryClient["searchTags"]>>;
};

const createMockDiscoveryClient = (): MockDiscoveryClient => ({
  ...createFakes().client,
  searchTags: vi.fn<DiscoveryClient["searchTags"]>().mockResolvedValue(ok([])),
});

const parseJson = (body: string): unknown => JSON.parse(body);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const getTagsLength = (parsed: unknown): number | undefined => {
  if (!isRecord(parsed)) {
    return undefined;
  }
  const tags = parsed["tags"];
  return Array.isArray(tags) ? tags.length : undefined;
};

const makeTagSearchResult = (name: string): TagSearchResult => ({
  name,
  count: 1000,
  url: `https://example.com/tag/${name}`,
});

describe("GET /api/tags/search", () => {
  let server: FastifyInstance;
  let mockDiscoveryClient: MockDiscoveryClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDiscoveryClient = createMockDiscoveryClient();
    server = Fastify({ logger: false });
    createTagSearchRoute(server, mockDiscoveryClient);
    await server.ready();
  });

  afterEach(() => {
    void server.close();
  });

  it("returns 200 with tags array on happy path", async () => {
    mockDiscoveryClient.searchTags.mockResolvedValue(
      ok([makeTagSearchResult("jazz"), makeTagSearchResult("jazz fusion")]),
    );

    const response = await server.inject({
      method: "GET",
      url: "/api/tags/search?q=jazz",
    });

    expect(response.statusCode).toBe(200);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && Array.isArray(parsed["tags"])).toBe(true);
    expect(getTagsLength(parsed)).toBe(2);
  });

  it("returns 503 when discovery searchTags fails", async () => {
    mockDiscoveryClient.searchTags.mockResolvedValue(
      err({ type: "NetworkError", message: "Connection refused" }),
    );

    const response = await server.inject({
      method: "GET",
      url: "/api/tags/search?q=jazz",
    });

    expect(response.statusCode).toBe(503);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && parsed["error"]).toBe("Discovery unavailable");
  });

  it("returns 400 when q parameter is missing", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/tags/search",
    });

    expect(response.statusCode).toBe(400);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && typeof parsed["error"] === "string").toBe(true);
  });

  it("returns 200 with empty tags array when discovery returns no results", async () => {
    mockDiscoveryClient.searchTags.mockResolvedValue(ok([]));

    const response = await server.inject({
      method: "GET",
      url: "/api/tags/search?q=xyznonexistent",
    });

    expect(response.statusCode).toBe(200);
    const parsed = parseJson(response.body);
    expect(isRecord(parsed) && Array.isArray(parsed["tags"])).toBe(true);
    expect(getTagsLength(parsed)).toBe(0);
  });
});
