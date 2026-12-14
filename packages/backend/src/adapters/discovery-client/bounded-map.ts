export type Deadline = {
  readonly expired: () => boolean;
  readonly reached: Promise<void>;
  readonly cancel: () => void;
};

export const createDeadline = (budgetMs: number): Deadline => {
  const state = { expired: false, cancel: (): void => undefined };
  const reached = new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      state.expired = true;
      resolve();
    }, budgetMs);
    state.cancel = (): void => clearTimeout(timer);
  });
  return {
    expired: () => state.expired,
    reached,
    cancel: () => state.cancel(),
  };
};

export type BoundedResults<R> = {
  readonly results: readonly (R | undefined)[];
  readonly complete: boolean;
};

export const mapWithinDeadline = async <T, R>(
  items: readonly T[],
  concurrency: number,
  deadline: Deadline,
  worker: (item: T) => Promise<R>,
): Promise<BoundedResults<R>> => {
  const entries = [...items.entries()];
  const state = {
    next: 0,
    results: items.map((): R | undefined => undefined),
  };
  const runLane = async (): Promise<void> => {
    const entry = entries[state.next];
    if (deadline.expired() || entry === undefined) {
      return;
    }
    state.next += 1;
    const [index, item] = entry;
    const result = await worker(item);
    state.results = state.results.map((existing, position) =>
      position === index ? result : existing,
    );
    return runLane();
  };
  const lanes = Array.from(
    { length: Math.min(concurrency, items.length) },
    runLane,
  );
  const complete = await Promise.race([
    Promise.all(lanes).then(() => true),
    deadline.reached.then(() => false),
  ]);
  return { results: state.results, complete };
};
