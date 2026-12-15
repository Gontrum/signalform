/**
 * LMS Queue Helpers
 *
 * Shared shell-facing helpers for sequentially adding track URLs to, inserting
 * them into, or removing track indexes from, the LMS queue, stopping at the
 * first failure.
 * Callers add their own error handling around the result.
 */

import type { LmsClient } from "./client.js";
import type { LmsError } from "./types.js";

export type SequentialAdd = {
  readonly addedCount: number;
  readonly error?: LmsError;
};

const sendUrlsSequentially = async (
  urls: readonly string[],
  send: LmsClient["addToQueue"],
  shouldContinue: () => boolean = () => true,
): Promise<SequentialAdd> =>
  urls.reduce<Promise<SequentialAdd>>(
    async (prevPromise, url) => {
      const prev = await prevPromise;
      if (prev.error !== undefined || !shouldContinue()) {
        return prev;
      }
      const result = await send(url);
      return result.ok
        ? { addedCount: prev.addedCount + 1 }
        : { ...prev, error: result.error };
    },
    Promise.resolve({ addedCount: 0 }),
  );

// `shouldContinue` is asked before every add; once it says no, the remaining URLs are left out without an error.
export const addUrlsSequentially = async (
  lmsClient: LmsClient,
  urls: readonly string[],
  shouldContinue?: () => boolean,
): Promise<SequentialAdd> =>
  sendUrlsSequentially(urls, lmsClient.addToQueue, shouldContinue);

// Every insert lands directly behind the playing track, so the last URL goes first to keep the given order.
export const insertUrlsBehindCurrent = async (
  lmsClient: LmsClient,
  urls: readonly string[],
): Promise<SequentialAdd> =>
  sendUrlsSequentially([...urls].reverse(), lmsClient.insertNext);

export type SequentialRemoval = {
  readonly removedPositions: readonly number[];
  readonly error?: LmsError;
};

// Callers pass indexes in descending order, so an earlier removal cannot shift a later index.
export const removeIndexesSequentially = async (
  lmsClient: LmsClient,
  trackIndexes: readonly number[],
): Promise<SequentialRemoval> =>
  trackIndexes.reduce<Promise<SequentialRemoval>>(
    async (prevPromise, trackIndex) => {
      const prev = await prevPromise;
      if (prev.error !== undefined) {
        return prev;
      }
      const result = await lmsClient.removeFromQueue(trackIndex);
      return result.ok
        ? { removedPositions: [...prev.removedPositions, trackIndex + 1] }
        : { ...prev, error: result.error };
    },
    Promise.resolve({ removedPositions: [] }),
  );
