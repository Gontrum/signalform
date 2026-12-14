import type { LbListen } from "../../listenbrainz-client/index.js";

export type ListenPageLimits = {
  readonly maxListens: number;
  readonly maxPages: number;
  readonly pageSize: number;
};

export type ListenPageRequest = {
  readonly page: number;
  readonly count: number;
  readonly maxTs: number | undefined;
};

export type ListenPageStep =
  | { readonly done: true }
  | { readonly done: false; readonly next: ListenPageRequest };

const DONE: ListenPageStep = { done: true };

const planPage = (
  page: number,
  maxTs: number | undefined,
  collected: number,
  limits: ListenPageLimits,
): ListenPageStep => {
  const remaining = limits.maxListens - collected;
  return remaining <= 0 || page >= limits.maxPages
    ? DONE
    : {
        done: false,
        next: { page, count: Math.min(limits.pageSize, remaining), maxTs },
      };
};

export const firstListenPage = (limits: ListenPageLimits): ListenPageStep =>
  planPage(0, undefined, 0, limits);

const oldestListenedAt = (batch: readonly LbListen[]): number =>
  Math.min(...batch.map((listen) => listen.listenedAt));

const cursorStuck = (
  previousMaxTs: number | undefined,
  oldest: number,
): boolean => previousMaxTs !== undefined && oldest >= previousMaxTs;

export const nextListenPage = (
  current: ListenPageRequest,
  batch: readonly LbListen[],
  collected: number,
  limits: ListenPageLimits,
): ListenPageStep => {
  if (batch.length === 0 || batch.length < current.count) {
    return DONE;
  }
  const oldest = oldestListenedAt(batch);
  return cursorStuck(current.maxTs, oldest)
    ? DONE
    : planPage(current.page + 1, oldest - 1, collected, limits);
};
