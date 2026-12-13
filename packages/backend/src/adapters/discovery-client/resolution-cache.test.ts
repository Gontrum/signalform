import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createResolutionCache } from "./resolution-cache.js";

describe("createResolutionCache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("evicts the oldest entry when full, counting a re-set as fresh", () => {
    const cache = createResolutionCache<string>({
      maxEntries: 2,
      positiveTtlMs: 1000,
      negativeTtlMs: 100,
    });

    cache.set("a", "1");
    cache.set("b", "2");
    cache.set("a", "1b");
    cache.set("c", "3");

    expect(cache.get("b")).toEqual({ hit: false });
    expect(cache.get("a")).toEqual({ hit: true, value: "1b" });
    expect(cache.get("c")).toEqual({ hit: true, value: "3" });
  });

  it("applies the negative TTL to undefined values", () => {
    const cache = createResolutionCache<string>({
      maxEntries: 10,
      positiveTtlMs: 1000,
      negativeTtlMs: 100,
    });

    cache.set("missing", undefined);
    cache.set("present", "x");
    vi.advanceTimersByTime(100);

    expect(cache.get("missing")).toEqual({ hit: false });
    expect(cache.get("present")).toEqual({ hit: true, value: "x" });
  });
});
