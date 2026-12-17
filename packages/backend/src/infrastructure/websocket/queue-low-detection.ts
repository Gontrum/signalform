// getStatus() delivers at most 3 upcoming tracks, so 3 means "3 or more".
const LOW_PREVIEW_MAX_LENGTH = 2;

// Signalform often plays a track first and adds the rest one by one; radio
// tracks must not land in between.
const SETTLED_POLL_COUNT = 5;

const RETRY_INTERVAL_MS = 30_000;

type QueueLowSettling = {
  readonly trackId: string;
  readonly previewLength: number;
  readonly pollCount: number;
};

export type QueueLowState = {
  readonly settling?: QueueLowSettling | undefined;
  readonly lastAttemptAtMs?: number | undefined;
};

export type QueueLowSample = {
  readonly mode: "play" | "pause" | "stop";
  readonly trackId?: string | undefined;
  readonly previewLength: number;
};

const advanceSettling = (
  previous: QueueLowSettling | undefined,
  { mode, trackId, previewLength }: QueueLowSample,
): QueueLowSettling | undefined => {
  if (mode !== "play" || trackId === undefined) {
    return undefined;
  }
  const isUnchanged =
    previous?.trackId === trackId && previous.previewLength === previewLength;
  return {
    trackId,
    previewLength,
    pollCount: isUnchanged ? previous.pollCount + 1 : 1,
  };
};

export const advanceQueueLowState = (
  previous: QueueLowState | undefined,
  sample: QueueLowSample,
): QueueLowState | undefined =>
  sample.previewLength > LOW_PREVIEW_MAX_LENGTH
    ? undefined
    : {
        settling: advanceSettling(previous?.settling, sample),
        lastAttemptAtMs: previous?.lastAttemptAtMs,
      };

export const shouldReplenishQueue = (
  state: QueueLowState | undefined,
  nowMs: number,
): boolean =>
  state?.settling !== undefined &&
  state.settling.pollCount >= SETTLED_POLL_COUNT &&
  (state.lastAttemptAtMs === undefined ||
    nowMs - state.lastAttemptAtMs >= RETRY_INTERVAL_MS);

export const recordReplenishAttempt = (
  state: QueueLowState | undefined,
  nowMs: number,
): QueueLowState => ({ ...state, lastAttemptAtMs: nowMs });
