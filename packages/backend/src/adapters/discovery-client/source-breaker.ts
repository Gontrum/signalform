import type { DiscoveryBreakerConfig } from "./types.js";

export type SourceBreaker = {
  readonly isOpen: () => boolean;
  readonly recordSuccess: () => void;
  readonly recordFailure: () => void;
};

type BreakerState = {
  readonly failures: number;
  readonly openedAt?: number;
};

export const createSourceBreaker = (
  config: DiscoveryBreakerConfig,
): SourceBreaker => {
  const ref = { current: { failures: 0 } as BreakerState };

  const isOpen = (): boolean => {
    const openedAt = ref.current.openedAt;
    return (
      openedAt !== undefined && Date.now() - openedAt < config.resetTimeoutMs
    );
  };

  const recordSuccess = (): void => {
    ref.current = { failures: 0 };
  };

  // A failed half-open probe re-opens at once: the count is already >= threshold.
  const recordFailure = (): void => {
    const failures = ref.current.failures + 1;
    ref.current =
      failures >= config.failureThreshold
        ? { failures, openedAt: Date.now() }
        : { failures };
  };

  return { isOpen, recordSuccess, recordFailure };
};
