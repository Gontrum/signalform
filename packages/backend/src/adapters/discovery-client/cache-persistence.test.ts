import { afterEach, describe, expect, it, vi } from "vitest";
import { createDebouncedTask } from "./cache-persistence.js";

afterEach(() => vi.useRealTimers());

describe("createDebouncedTask", () => {
  it("runs only the last scheduled task after the debounce interval", () => {
    vi.useFakeTimers();
    const task = vi.fn();
    const debounced = createDebouncedTask(task, 250);

    debounced.schedule();
    vi.advanceTimersByTime(200);
    debounced.schedule();
    vi.advanceTimersByTime(249);
    expect(task).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("cancels a pending task", () => {
    vi.useFakeTimers();
    const task = vi.fn();
    const debounced = createDebouncedTask(task, 250);

    debounced.schedule();
    debounced.cancel();
    vi.advanceTimersByTime(250);

    expect(task).not.toHaveBeenCalled();
  });
});
