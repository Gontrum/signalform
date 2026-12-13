/**
 * Health core tests — pure, synchronous, no mocks.
 *
 * toLmsStatus    — both branches
 * toLastFmStatus — all circuit states × proRequired
 * evaluateHealth — all status combinations
 */

import { describe, it, expect } from "vitest";
import { toLmsStatus, toLastFmStatus, evaluateHealth } from "./service.js";

describe("toLmsStatus()", () => {
  it("returns 'connected' when ok is true", () => {
    expect(toLmsStatus(true)).toBe("connected");
  });

  it("returns 'disconnected' when ok is false", () => {
    expect(toLmsStatus(false)).toBe("disconnected");
  });
});

describe("toLastFmStatus()", () => {
  it.each([
    ["CLOSED", false, "available"],
    ["HALF_OPEN", false, "available"],
    ["OPEN", false, "circuit open"],
    ["CLOSED", true, "pro required"],
    ["HALF_OPEN", true, "pro required"],
    ["OPEN", true, "circuit open"],
  ] as const)("%s + proRequired=%s → %s", (state, proRequired, expected) => {
    expect(toLastFmStatus(state, proRequired)).toBe(expected);
  });
});

describe("evaluateHealth()", () => {
  it("connected + available → healthy 200", () => {
    const result = evaluateHealth("connected", "available");
    expect(result.status).toBe("healthy");
    expect(result.httpStatus).toBe(200);
    expect(result.dependencies).toEqual({
      lms: "connected",
      lastfm: "available",
    });
  });

  it("connected + circuit open → degraded 200", () => {
    const result = evaluateHealth("connected", "circuit open");
    expect(result.status).toBe("degraded");
    expect(result.httpStatus).toBe(200);
    expect(result.dependencies).toEqual({
      lms: "connected",
      lastfm: "circuit open",
    });
  });

  it("disconnected + available → unhealthy 503", () => {
    const result = evaluateHealth("disconnected", "available");
    expect(result.status).toBe("unhealthy");
    expect(result.httpStatus).toBe(503);
    expect(result.dependencies).toEqual({
      lms: "disconnected",
      lastfm: "available",
    });
  });

  it("disconnected + circuit open → unhealthy 503", () => {
    const result = evaluateHealth("disconnected", "circuit open");
    expect(result.status).toBe("unhealthy");
    expect(result.httpStatus).toBe(503);
    expect(result.dependencies).toEqual({
      lms: "disconnected",
      lastfm: "circuit open",
    });
  });

  it("connected + pro required → degraded 200", () => {
    const result = evaluateHealth("connected", "pro required");
    expect(result.status).toBe("degraded");
    expect(result.httpStatus).toBe(200);
    expect(result.dependencies.lastfm).toBe("pro required");
    expect(result.dependencies.lms).toBe("connected");
  });

  it("disconnected + pro required → unhealthy 503", () => {
    const result = evaluateHealth("disconnected", "pro required");
    expect(result.status).toBe("unhealthy");
    expect(result.httpStatus).toBe(503);
    expect(result.dependencies).toEqual({
      lms: "disconnected",
      lastfm: "pro required",
    });
  });
});
