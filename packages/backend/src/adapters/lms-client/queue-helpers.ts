/**
 * LMS Queue Helpers
 *
 * Shared shell-facing helpers for sequentially adding track URLs to, or
 * removing track indexes from, the LMS queue, stopping at the first failure.
 * Callers add their own error handling around the result.
 */

import { ok, type Result } from "@signalform/shared";
import type { LmsClient } from "./client.js";
import type { LmsError } from "./types.js";

export const addUrlsSequentially = async (
  lmsClient: LmsClient,
  urls: readonly string[],
): Promise<Result<void, LmsError>> =>
  urls.reduce<Promise<Result<void, LmsError>>>(
    async (prevPromise, url) => {
      const prev = await prevPromise;
      if (!prev.ok) {
        return prev;
      }
      return lmsClient.addToQueue(url);
    },
    Promise.resolve(ok(undefined)),
  );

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
