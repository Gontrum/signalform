import { err, ok, type Result } from "@signalform/shared";
import type { FastifyBaseLogger } from "fastify";
import type {
  LmsClient,
  LmsError,
} from "../../../adapters/lms-client/index.js";
import { findAppendedTrackIndex, planRestoreMove } from "../core/service.js";
import type { QueueError } from "../core/types.js";

type RestorePositionError = {
  readonly step:
    | "read queue after append"
    | "find appended track"
    | "plan move"
    | "move track";
  readonly cause: LmsError | QueueError;
};

type TrackToRestore = {
  readonly trackUrl: string;
  readonly trackIndex: number;
};

const moveAppendedTrack = async (
  lmsClient: LmsClient,
  { trackUrl, trackIndex }: TrackToRestore,
): Promise<Result<void, RestorePositionError>> => {
  const queueAfterAppend = await lmsClient.getQueue();
  if (!queueAfterAppend.ok) {
    return err({
      step: "read queue after append",
      cause: queueAfterAppend.error,
    });
  }

  const appendedIndex = findAppendedTrackIndex(
    queueAfterAppend.value,
    trackUrl,
  );
  if (!appendedIndex.ok) {
    return err({ step: "find appended track", cause: appendedIndex.error });
  }

  const move = planRestoreMove(
    appendedIndex.value,
    trackIndex,
    queueAfterAppend.value.length,
  );
  if (!move.ok) {
    return err({ step: "plan move", cause: move.error });
  }
  if (move.value === undefined) {
    return ok(undefined);
  }

  const moved = await lmsClient.moveQueueTrack(
    move.value.fromIndex,
    move.value.toIndex,
  );
  return moved.ok
    ? ok(undefined)
    : err({ step: "move track", cause: moved.error });
};

export const restoreTrack = async (
  lmsClient: LmsClient,
  log: FastifyBaseLogger,
  track: TrackToRestore,
): Promise<Result<void, LmsError>> => {
  const appended = await lmsClient.addToQueue(track.trackUrl);
  if (!appended.ok) {
    return appended;
  }

  const positioned = await moveAppendedTrack(lmsClient, track);
  if (!positioned.ok) {
    // Not an error for the caller: a retry would append the track a second time.
    log.warn(
      {
        event: "queue_restore_position_failed",
        step: positioned.error.step,
        trackIndex: track.trackIndex,
        error: positioned.error.cause,
      },
      "Queue restore left the track at the end of the queue",
    );
  }
  return ok(undefined);
};
