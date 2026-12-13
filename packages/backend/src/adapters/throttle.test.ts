import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createThrottle } from "./throttle.js";

describe("createThrottle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    startedAt.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const startedAt = vi.fn<(time: number) => void>();
  const starts = (): readonly number[] =>
    startedAt.mock.calls.map(([time]) => time);

  const recordStart = (value: string) => (): Promise<string> => {
    startedAt(Date.now());
    return Promise.resolve(value);
  };

  it("starts the first call immediately", async () => {
    const throttle = createThrottle(1000);

    const result = throttle(recordStart("a"));
    await vi.advanceTimersByTimeAsync(0);

    expect(starts()).toStrictEqual([0]);
    await expect(result).resolves.toBe("a");
  });

  it("spaces consecutive starts by at least the minimum interval", async () => {
    const throttle = createThrottle(1100);

    const results = Promise.all([
      throttle(recordStart("a")),
      throttle(recordStart("b")),
      throttle(recordStart("c")),
    ]);

    await vi.advanceTimersByTimeAsync(1099);
    expect(starts()).toStrictEqual([0]);

    await vi.advanceTimersByTimeAsync(1);
    expect(starts()).toStrictEqual([0, 1100]);

    await vi.advanceTimersByTimeAsync(1100);
    expect(starts()).toStrictEqual([0, 1100, 2200]);
    await expect(results).resolves.toStrictEqual(["a", "b", "c"]);
  });

  it("does not delay a call once the interval has already elapsed", async () => {
    const throttle = createThrottle(100);

    await throttle(recordStart("a"));
    await vi.advanceTimersByTimeAsync(500);
    const second = throttle(recordStart("b"));
    await vi.advanceTimersByTimeAsync(0);

    expect(starts()).toStrictEqual([0, 500]);
    await expect(second).resolves.toBe("b");
  });

  it("keeps the chain running after a rejected call", async () => {
    const throttle = createThrottle(100);

    const failing = throttle(() => {
      startedAt(Date.now());
      return Promise.reject(new Error("boom"));
    });
    const next = throttle(recordStart("after"));
    const failingAssertion = expect(failing).rejects.toThrow("boom");

    await vi.advanceTimersByTimeAsync(100);

    await failingAssertion;
    await expect(next).resolves.toBe("after");
    expect(starts()).toStrictEqual([0, 100]);
  });

  it("keeps the chain running after a call that never settles", async () => {
    const throttle = createThrottle(100);

    void throttle(() => {
      startedAt(Date.now());
      return new Promise<string>(() => undefined);
    });
    const next = throttle(recordStart("after"));

    await vi.advanceTimersByTimeAsync(100);

    await expect(next).resolves.toBe("after");
    expect(starts()).toStrictEqual([0, 100]);
  });
});
