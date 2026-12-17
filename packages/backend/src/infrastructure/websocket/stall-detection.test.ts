import { describe, expect, test } from "vitest";
import {
  abandonedStall,
  advanceStallState,
  hasJustReachedStallThreshold,
  shouldForceTrackAdvance,
  type StallPollSample,
  type TrackStallState,
} from "./stall-detection.js";

const DURATION = 200;

const playing = (
  time: number,
  overrides: Partial<StallPollSample> = {},
): StallPollSample => ({
  mode: "play",
  time,
  duration: DURATION,
  trackId: "track-a",
  ...overrides,
});

/** Replays a poll sequence and keeps every intermediate state for assertion. */
const replay = (
  samples: readonly StallPollSample[],
): ReadonlyArray<TrackStallState | undefined> =>
  samples.reduce<ReadonlyArray<TrackStallState | undefined>>(
    (states, sample) => [...states, advanceStallState(states.at(-1), sample)],
    [],
  );

const stallCounts = (
  states: ReadonlyArray<TrackStallState | undefined>,
): ReadonlyArray<number | undefined> =>
  states.map((state) => state?.stallCount);

const interventions = (
  states: ReadonlyArray<TrackStallState | undefined>,
): readonly boolean[] => states.map(shouldForceTrackAdvance);

/** What each poll of a replayed run reports as an abandoned count. */
const abandonedStalls = (
  states: ReadonlyArray<TrackStallState | undefined>,
): ReadonlyArray<TrackStallState | undefined> =>
  states.map((state, index) => abandonedStall(states[index - 1], state));

describe("advanceStallState", () => {
  test("restarts the count on every poll that made progress at the track end", () => {
    const states = replay([
      playing(199.5),
      playing(199.75),
      playing(200),
      playing(200.25),
      playing(200.5),
      playing(200.75),
    ]);

    expect(stallCounts(states)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(interventions(states)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(states.at(-1)?.lastTime).toBe(200.75);
  });

  test("counts identical positions up and only intervenes on the fifth", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(200),
      playing(200),
      playing(200),
    ]);

    expect(stallCounts(states)).toEqual([1, 2, 3, 4, 5]);
    expect(interventions(states)).toEqual([false, false, false, false, true]);
  });

  test("keeps counting past the threshold while the freeze persists", () => {
    const states = replay(Array.from({ length: 7 }, () => playing(200)));

    expect(stallCounts(states)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(interventions(states)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
  });

  test("treats a 0.05s move as progress and restarts the count", () => {
    const barelyMoved = replay([playing(200), playing(200.05)]);
    const clearlyMoved = replay([playing(200), playing(200.2)]);

    expect(stallCounts(barelyMoved)).toEqual([1, 1]);
    expect(barelyMoved.at(-1)?.lastTime).toBe(200.05);
    expect(stallCounts(clearlyMoved)).toEqual([1, 1]);
    expect(clearlyMoved.at(-1)?.lastTime).toBe(200.2);
  });

  test("never intervenes on a steady sub-tenth-of-a-second drift", () => {
    const states = replay([
      playing(200),
      playing(200.05),
      playing(200.1),
      playing(200.15),
      playing(200.2),
      playing(200.25),
      playing(200.3),
      playing(200.35),
    ]);

    expect(stallCounts(states)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(interventions(states).some(Boolean)).toBe(false);
  });

  test("lets a single moving poll mid-count prevent the intervention", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(200.2),
      playing(200.2),
      playing(200.2),
      playing(200.2),
    ]);

    expect(stallCounts(states)).toEqual([1, 2, 1, 2, 3, 4]);
    expect(interventions(states).some(Boolean)).toBe(false);
  });

  test("compares against the previous poll, so a jump back counts as progress", () => {
    const states = replay([playing(200), playing(200.3), playing(200)]);

    expect(stallCounts(states)).toEqual([1, 1, 1]);
    expect(states[1]?.lastTime).toBe(200.3);
    expect(states[2]?.lastTime).toBe(200);
  });

  test("restarts the count when a different track reaches its end mid-count", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(200, { trackId: "track-b" }),
      playing(200, { trackId: "track-b" }),
    ]);

    expect(stallCounts(states)).toEqual([1, 2, 1, 2]);
    expect(states[2]?.trackId).toBe("track-b");
    expect(interventions(states)).toEqual([false, false, false, false]);
  });

  test("discards the state when a seek leaves the end window", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(60),
      playing(200),
    ]);

    expect(stallCounts(states)).toEqual([1, 2, undefined, 1]);
    expect(states[2]).toBeUndefined();
    expect(interventions(states)).toEqual([false, false, false, false]);
  });

  test("treats the last half second as the end window and anything before it as not", () => {
    expect(advanceStallState(undefined, playing(199.49))).toBeUndefined();
    expect(advanceStallState(undefined, playing(199.5))?.stallCount).toBe(1);
  });

  test("discards the state while the player is paused or stopped", () => {
    const pausedRun = replay([
      playing(200),
      playing(200),
      playing(200, { mode: "pause" }),
    ]);
    const stoppedRun = replay([
      playing(200),
      playing(200),
      playing(200, { mode: "stop" }),
    ]);

    expect(stallCounts(pausedRun)).toEqual([1, 2, undefined]);
    expect(stallCounts(stoppedRun)).toEqual([1, 2, undefined]);
  });

  test("never arms for a stream whose duration is unknown", () => {
    const states = replay(
      Array.from({ length: 10 }, () => playing(3600, { duration: 0 })),
    );

    expect(states.every((state) => state === undefined)).toBe(true);
    expect(interventions(states).some(Boolean)).toBe(false);
  });

  test("never arms while no track is reported", () => {
    const states = replay(
      Array.from({ length: 6 }, () => playing(200, { trackId: undefined })),
    );

    expect(states.every((state) => state === undefined)).toBe(true);
  });

  test("drops a count that was running when the track disappears", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(200, { trackId: undefined }),
      playing(200),
    ]);

    expect(stallCounts(states)).toEqual([1, 2, undefined, 1]);
  });
});

describe("shouldForceTrackAdvance", () => {
  test("stays quiet without state and below five consecutive stalls", () => {
    expect(shouldForceTrackAdvance(undefined)).toBe(false);
    expect(
      shouldForceTrackAdvance({ trackId: "a", stallCount: 1, lastTime: 200 }),
    ).toBe(false);
    expect(
      shouldForceTrackAdvance({ trackId: "a", stallCount: 4, lastTime: 200 }),
    ).toBe(false);
  });

  test("fires from the fifth consecutive stall onwards", () => {
    expect(
      shouldForceTrackAdvance({ trackId: "a", stallCount: 5, lastTime: 200 }),
    ).toBe(true);
    expect(
      shouldForceTrackAdvance({ trackId: "a", stallCount: 9, lastTime: 200 }),
    ).toBe(true);
  });
});

describe("hasJustReachedStallThreshold", () => {
  test("is true on the fifth frozen poll only", () => {
    const states = replay(Array.from({ length: 7 }, () => playing(200)));

    expect(states.map(hasJustReachedStallThreshold)).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(hasJustReachedStallThreshold(undefined)).toBe(false);
  });
});

describe("abandonedStall", () => {
  test("reports the count that reached two and then ended in progress", () => {
    const states = replay([playing(200), playing(200), playing(200.4)]);

    expect(stallCounts(states)).toEqual([1, 2, 1]);
    expect(abandonedStalls(states)).toEqual([
      undefined,
      undefined,
      { trackId: "track-a", stallCount: 2, lastTime: 200 },
    ]);
  });

  test("reports the highest count reached, not the threshold", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(200),
      playing(200),
      playing(200.4),
    ]);

    expect(abandonedStalls(states).at(-1)).toEqual({
      trackId: "track-a",
      stallCount: 4,
      lastTime: 200,
    });
  });

  test("stays silent for a count that only ever reached one", () => {
    const states = replay([playing(200), playing(200.4), playing(200.8)]);

    expect(stallCounts(states)).toEqual([1, 1, 1]);
    expect(abandonedStalls(states).every((stall) => stall === undefined)).toBe(
      true,
    );
  });

  test("reports a count that ended because the track changed", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(200, { trackId: "track-b" }),
    ]);

    expect(abandonedStalls(states).at(-1)).toEqual({
      trackId: "track-a",
      stallCount: 2,
      lastTime: 200,
    });
  });

  test("reports a count that ended because playback left the end window", () => {
    const states = replay([playing(200), playing(200), playing(60)]);

    expect(abandonedStalls(states).at(-1)).toEqual({
      trackId: "track-a",
      stallCount: 2,
      lastTime: 200,
    });
  });

  test("stays silent while the count is still climbing", () => {
    const states = replay([
      playing(200),
      playing(200),
      playing(200),
      playing(200),
      playing(200),
    ]);

    expect(stallCounts(states)).toEqual([1, 2, 3, 4, 5]);
    expect(abandonedStalls(states).every((stall) => stall === undefined)).toBe(
      true,
    );
  });

  test("stays silent for a count that intervened instead of being abandoned", () => {
    expect(
      abandonedStall(
        { trackId: "track-a", stallCount: 5, lastTime: 200 },
        undefined,
      ),
    ).toBeUndefined();
  });
});
