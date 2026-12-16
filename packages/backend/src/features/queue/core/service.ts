import {
  err,
  fromThrowable,
  ok,
  type QueueTrack,
  type Result,
} from "@signalform/shared";
import type { QueueError } from "./types.js";

type QueueMutationCommand =
  | {
      readonly type: "remove";
      readonly trackIndex: number;
    }
  | {
      readonly type: "reorder";
      readonly fromIndex: number;
      readonly toIndex: number;
    };

const isValidTrackIndex = (value: number): boolean => {
  return Number.isInteger(value) && value >= 0 && value <= 9999;
};

export const createRemoveQueueCommand = (
  trackIndex: number,
): Result<QueueMutationCommand, QueueError> => {
  if (!isValidTrackIndex(trackIndex)) {
    return err({
      type: "InvalidInput",
      message: "trackIndex must be a non-negative integer",
    });
  }

  return ok({
    type: "remove",
    trackIndex,
  });
};

export const createReorderQueueCommand = (
  fromIndex: number,
  toIndex: number,
): Result<QueueMutationCommand, QueueError> => {
  if (!isValidTrackIndex(fromIndex)) {
    return err({
      type: "InvalidInput",
      message: "fromIndex must be a non-negative integer",
    });
  }

  if (!isValidTrackIndex(toIndex)) {
    return err({
      type: "InvalidInput",
      message: "toIndex must be a non-negative integer",
    });
  }

  if (fromIndex === toIndex) {
    return err({
      type: "InvalidInput",
      message: "fromIndex and toIndex must be different",
    });
  }

  return ok({
    type: "reorder",
    fromIndex,
    toIndex,
  });
};

export const findCurrentTrackIndex = (
  tracks: readonly QueueTrack[],
): Result<number, QueueError> => {
  const currentIndex = tracks.findIndex((track) => track.isCurrent);

  return currentIndex === -1
    ? err({
        type: "InvalidResponse",
        message: "queue has no current track",
      })
    : ok(currentIndex);
};

const findIndexByUrl = (
  tracks: readonly QueueTrack[],
  url: string,
  currentIndex: number,
): number | undefined => {
  const urls = tracks.map((track) => track.url);
  const behind = urls.indexOf(url, currentIndex + 1);

  // Playback can advance onto the inserted track between insert and read.
  if (behind !== currentIndex + 1 && urls[currentIndex] === url) {
    return currentIndex;
  }

  if (behind !== -1) {
    return behind;
  }

  const before = urls.slice(0, currentIndex).lastIndexOf(url);
  return before === -1 ? undefined : before;
};

const trackBehindCurrent = (
  tracks: readonly QueueTrack[],
): QueueTrack | undefined => {
  const currentIndex = findCurrentTrackIndex(tracks);
  return currentIndex.ok ? tracks[currentIndex.value + 1] : undefined;
};

const hasNewTrackBehindCurrent = (
  tracksBeforeInsert: readonly QueueTrack[],
  tracksAfterInsert: readonly QueueTrack[],
): boolean => {
  const next = trackBehindCurrent(tracksAfterInsert);

  // At its playlist limit LMS drops a track per insert, so the length can stay the same.
  return (
    next !== undefined &&
    (tracksAfterInsert.length > tracksBeforeInsert.length ||
      next.url !== trackBehindCurrent(tracksBeforeInsert)?.url)
  );
};

export const findInsertedTrackIndex = (
  tracksBeforeInsert: readonly QueueTrack[],
  tracksAfterInsert: readonly QueueTrack[],
  insertedUrl: string,
): Result<number, QueueError> => {
  const currentIndex = findCurrentTrackIndex(tracksAfterInsert);
  if (!currentIndex.ok) {
    return currentIndex;
  }

  const matchingIndex = findIndexByUrl(
    tracksAfterInsert,
    insertedUrl,
    currentIndex.value,
  );
  if (matchingIndex !== undefined) {
    return ok(matchingIndex);
  }

  // LMS re-encodes file URLs only; any other mismatch means the track is missing.
  if (
    insertedUrl.startsWith("file://") &&
    hasNewTrackBehindCurrent(tracksBeforeInsert, tracksAfterInsert)
  ) {
    return ok(currentIndex.value + 1);
  }

  return err({
    type: "InvalidResponse",
    message: "inserted track not found in queue",
  });
};

const toComparableUrl = (url: string): string => {
  // LMS re-encodes file URLs only, so all others have to match exactly.
  if (!url.startsWith("file://")) {
    return url;
  }

  const decoded = fromThrowable(
    () => decodeURIComponent(url),
    () => url,
  );
  return (decoded.ok ? decoded.value : decoded.error).normalize("NFC");
};

export const findAppendedTrackIndex = (
  tracksAfterAppend: readonly QueueTrack[],
  appendedUrl: string,
): Result<number, QueueError> => {
  const index = tracksAfterAppend
    .map(({ url }) => (url === undefined ? undefined : toComparableUrl(url)))
    .lastIndexOf(toComparableUrl(appendedUrl));

  return index === -1
    ? err({
        type: "InvalidResponse",
        message: "appended track not found in queue",
      })
    : ok(index);
};

export type QueueMove = {
  readonly fromIndex: number;
  readonly toIndex: number;
};

export const planRestoreMove = (
  appendedIndex: number,
  targetIndex: number,
  queueLength: number,
): Result<QueueMove | undefined, QueueError> => {
  if (!isValidTrackIndex(targetIndex)) {
    return err({
      type: "InvalidInput",
      message: "targetIndex must be a non-negative integer",
    });
  }

  return targetIndex === appendedIndex || targetIndex >= queueLength
    ? ok(undefined)
    : ok({ fromIndex: appendedIndex, toIndex: targetIndex });
};
