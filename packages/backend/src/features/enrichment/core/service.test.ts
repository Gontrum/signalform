import { describe, expect, it } from "vitest";
import { mapDiscoveryError } from "./service.js";

describe("mapDiscoveryError", () => {
  it("maps NotFoundError to NotFound and keeps the message", () => {
    expect(
      mapDiscoveryError({ type: "NotFoundError", message: "no artist" }),
    ).toEqual({ type: "NotFound", message: "no artist" });
  });

  it.each(["CircuitOpenError", "NetworkError", "ApiError", "TimeoutError"])(
    "maps %s to Unavailable",
    (type) => {
      expect(mapDiscoveryError({ type, message: "down" })).toEqual({
        type: "Unavailable",
        message: "down",
      });
    },
  );
});
