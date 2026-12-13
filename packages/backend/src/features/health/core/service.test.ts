import { describe, it, expect } from "vitest";
import { toLmsStatus, evaluateHealth } from "./service.js";

describe("toLmsStatus()", () => {
  it("returns 'connected' when ok is true", () => {
    expect(toLmsStatus(true)).toBe("connected");
  });

  it("returns 'disconnected' when ok is false", () => {
    expect(toLmsStatus(false)).toBe("disconnected");
  });
});

describe("evaluateHealth()", () => {
  it("connected → healthy 200", () => {
    expect(evaluateHealth("connected")).toEqual({
      status: "healthy",
      httpStatus: 200,
      dependencies: { lms: "connected" },
    });
  });

  it("disconnected → unhealthy 503", () => {
    expect(evaluateHealth("disconnected")).toEqual({
      status: "unhealthy",
      httpStatus: 503,
      dependencies: { lms: "disconnected" },
    });
  });
});
