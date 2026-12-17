import { describe, expect, test } from "vitest";
import {
  advanceQueueLowState,
  recordReplenishAttempt,
  shouldReplenishQueue,
  type QueueLowSample,
  type QueueLowState,
} from "./queue-low-detection.js";

const NOW = 1_000_000;

const low = (overrides: Partial<QueueLowSample> = {}): QueueLowSample => ({
  mode: "play",
  trackId: "track-a",
  previewLength: 0,
  ...overrides,
});

const polls = (
  count: number,
  overrides: Partial<QueueLowSample> = {},
): readonly QueueLowSample[] =>
  Array.from({ length: count }, () => low(overrides));

const replay = (
  samples: readonly QueueLowSample[],
  initial?: QueueLowState,
): QueueLowState | undefined =>
  samples.reduce<QueueLowState | undefined>(advanceQueueLowState, initial);

const firesAfter = (
  samples: readonly QueueLowSample[],
  initial?: QueueLowState,
  nowMs: number = NOW,
): boolean => shouldReplenishQueue(replay(samples, initial), nowMs);

const attempted = (): QueueLowState =>
  recordReplenishAttempt(replay(polls(5)), NOW);

describe("settling", () => {
  test("fires on the fifth unchanged low poll, not on the fourth", () => {
    expect(firesAfter([])).toBe(false);
    expect(firesAfter(polls(4))).toBe(false);
    expect(firesAfter(polls(5))).toBe(true);
  });

  test("counts two upcoming tracks as low and three as not", () => {
    expect(firesAfter(polls(5, { previewLength: 2 }))).toBe(true);
    expect(firesAfter(polls(10, { previewLength: 3 }))).toBe(false);
  });

  test("restarts when the track changes", () => {
    const changed = { trackId: "track-b" };

    expect(firesAfter([...polls(4), ...polls(4, changed)])).toBe(false);
    expect(firesAfter([...polls(4), ...polls(5, changed)])).toBe(true);
  });

  test("restarts when the preview length changes", () => {
    const changed = { previewLength: 1 };

    expect(firesAfter([...polls(4), ...polls(4, changed)])).toBe(false);
    expect(firesAfter([...polls(4), ...polls(5, changed)])).toBe(true);
  });

  test("never fires without a current track", () => {
    expect(firesAfter(polls(10, { trackId: undefined }))).toBe(false);
  });

  test.each(["pause", "stop"] as const)(
    "does not fire in mode %s and settles anew afterwards",
    (mode) => {
      const interrupted = [...polls(5), ...polls(10, { mode })];

      expect(firesAfter(interrupted)).toBe(false);
      expect(firesAfter([...interrupted, ...polls(4)])).toBe(false);
      expect(firesAfter([...interrupted, ...polls(5)])).toBe(true);
    },
  );
});

describe("retry interval", () => {
  test("allows the next attempt at 30 seconds, not a millisecond earlier", () => {
    expect(firesAfter(polls(1), attempted(), NOW + 29_999)).toBe(false);
    expect(firesAfter(polls(1), attempted(), NOW + 30_000)).toBe(true);
  });

  test("is measured from the last attempt, not from the first", () => {
    const second = recordReplenishAttempt(attempted(), NOW + 30_000);

    expect(firesAfter(polls(1), second, NOW + 59_999)).toBe(false);
    expect(firesAfter(polls(1), second, NOW + 60_000)).toBe(true);
  });

  test.each([
    ["a track change", polls(5, { trackId: "track-b" })],
    ["a preview change", polls(5, { previewLength: 2 })],
    ["a pause", [...polls(3, { mode: "pause" }), ...polls(5)]],
    ["a stop", [...polls(3, { mode: "stop" }), ...polls(5)]],
    ["a missing track", [...polls(1, { trackId: undefined }), ...polls(5)]],
  ])("survives %s", (_name, samples) => {
    expect(firesAfter(samples, attempted(), NOW + 29_999)).toBe(false);
    expect(firesAfter(samples, attempted(), NOW + 30_000)).toBe(true);
  });

  test.each(["play", "pause"] as const)(
    "is forgotten once the queue was refilled in mode %s",
    (mode) => {
      const refilled = replay(
        polls(1, { previewLength: 3, mode }),
        attempted(),
      );

      expect(refilled).toBeUndefined();
      expect(firesAfter(polls(4), refilled, NOW + 1)).toBe(false);
      expect(firesAfter(polls(5), refilled, NOW + 1)).toBe(true);
    },
  );
});
