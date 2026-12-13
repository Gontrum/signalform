export type Throttle = <T>(fn: () => Promise<T>) => Promise<T>;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const createThrottle = (minIntervalMs: number): Throttle => {
  type ThrottleState = {
    readonly gate: Promise<void>;
    readonly lastStart?: number;
  };

  const ref = {
    current: { gate: Promise.resolve() } as ThrottleState,
  };

  const waitForSlot = async (): Promise<void> => {
    const lastStart = ref.current.lastStart;
    const wait =
      lastStart === undefined ? 0 : lastStart + minIntervalMs - Date.now();
    if (wait > 0) {
      await delay(wait);
    }
    ref.current = { ...ref.current, lastStart: Date.now() };
  };

  return <T>(fn: () => Promise<T>): Promise<T> => {
    // The gate only ever resolves, so a failing fn cannot jam later callers.
    const gate = ref.current.gate.then(waitForSlot);
    ref.current = { ...ref.current, gate };
    return gate.then(fn);
  };
};
