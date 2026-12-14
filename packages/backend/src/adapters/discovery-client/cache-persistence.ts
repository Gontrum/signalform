export type DebouncedTask = {
  readonly schedule: () => void;
  readonly cancel: () => void;
};

export const createDebouncedTask = (
  task: () => void,
  delayMs: number,
): DebouncedTask => {
  const timer = {
    current: undefined as ReturnType<typeof setTimeout> | undefined,
  };

  const cancel = (): void => {
    if (timer.current === undefined) {
      return;
    }
    clearTimeout(timer.current);
    timer.current = undefined;
  };

  const schedule = (): void => {
    cancel();
    timer.current = setTimeout(() => {
      timer.current = undefined;
      task();
    }, delayMs);
  };

  return { schedule, cancel };
};
