import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSourceBreaker } from "./source-breaker.js";

describe("createSourceBreaker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens at the threshold and lets a probe through after the reset timeout", () => {
    const breaker = createSourceBreaker({
      failureThreshold: 2,
      resetTimeoutMs: 1000,
    });

    breaker.recordFailure();
    expect(breaker.isOpen()).toBe(false);
    breaker.recordFailure();
    expect(breaker.isOpen()).toBe(true);

    vi.advanceTimersByTime(1000);
    expect(breaker.isOpen()).toBe(false);
  });

  it("re-opens immediately when the half-open probe fails", () => {
    const breaker = createSourceBreaker({
      failureThreshold: 2,
      resetTimeoutMs: 1000,
    });
    breaker.recordFailure();
    breaker.recordFailure();
    vi.advanceTimersByTime(1000);

    breaker.recordFailure();

    expect(breaker.isOpen()).toBe(true);
  });

  it("closes again after a success", () => {
    const breaker = createSourceBreaker({
      failureThreshold: 2,
      resetTimeoutMs: 1000,
    });
    breaker.recordFailure();
    breaker.recordSuccess();
    breaker.recordFailure();

    expect(breaker.isOpen()).toBe(false);
  });
});
