const INTEGER_SECONDS = /^\d+$/;
const MONTH_NAME = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i;
const CLOCK_TIME = /\b\d{1,2}:\d{2}:\d{2}\b/;

// Date.parse alone is too lenient (V8 turns "foo 1" into a date), so require
// the month name and clock time every HTTP-date form carries.
const looksLikeHttpDate = (value: string): boolean =>
  MONTH_NAME.test(value) && CLOCK_TIME.test(value);

export const parseRetryAfter = (
  header: string | null | undefined,
  nowMs: number,
): number | undefined => {
  const value = header?.trim() ?? "";
  if (value === "") {
    return undefined;
  }
  if (INTEGER_SECONDS.test(value)) {
    return Number(value) * 1000;
  }
  if (!looksLikeHttpDate(value)) {
    return undefined;
  }
  const dateMs = Date.parse(value);
  return Number.isNaN(dateMs) ? undefined : Math.max(0, dateMs - nowMs);
};

export type RetryDelayInput = {
  readonly attempt: number;
  readonly retryAfterMs?: number;
  readonly minimumIntervalMs?: number;
  readonly baseMs: number;
  readonly maxRetries: number;
  readonly elapsedMs: number;
  readonly budgetMs: number;
};

export const nextRetryDelay = (input: RetryDelayInput): number | undefined => {
  if (input.attempt >= input.maxRetries) {
    return undefined;
  }
  const retryAfterMs =
    input.retryAfterMs === undefined || Number.isNaN(input.retryAfterMs)
      ? 0
      : input.retryAfterMs;
  const delay = Math.max(retryAfterMs, input.baseMs * 2 ** input.attempt);
  const effectiveDelay = Math.max(delay, input.minimumIntervalMs ?? 0);
  return input.elapsedMs + effectiveDelay > input.budgetMs
    ? undefined
    : effectiveDelay;
};
