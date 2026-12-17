import { err, ok, type QueueTrack, type Result } from "@signalform/shared";
import {
  addUrlsSequentially,
  insertUrlsBehindCurrent,
  type LmsClient,
  type LmsError,
} from "../../../adapters/lms-client/index.js";
import { recordUserTransportCommand } from "../../../infrastructure/transport-commands.js";
import {
  clearRadioModeContexts,
  recordQueueReplaced,
} from "../../radio-mode/shell/radio-state.js";
import {
  findCurrentTrackIndex,
  findInsertedTrackIndex,
} from "../core/service.js";
import type { QueueError } from "../core/types.js";

type InsertAndPlayStep =
  | "read queue"
  | "play first track"
  | "add further tracks"
  | "insert tracks"
  | "read queue after insert"
  | "jump to first inserted track";

type InsertAndPlayError =
  | {
      readonly type: "LmsCallFailed";
      readonly step: InsertAndPlayStep;
      readonly lmsError: LmsError;
    }
  | { readonly type: "UnexpectedQueue"; readonly message: string };

type InsertAndPlayResult = Result<void, InsertAndPlayError>;

const lmsCallFailed = (
  step: InsertAndPlayStep,
  lmsError: LmsError,
): InsertAndPlayResult => err({ type: "LmsCallFailed", step, lmsError });

const unexpectedQueue = ({ message }: QueueError): InsertAndPlayResult =>
  err({ type: "UnexpectedQueue", message });

const playIntoEmptyQueue = async (
  lmsClient: LmsClient,
  firstUrl: string,
  furtherUrls: readonly string[],
): Promise<InsertAndPlayResult> => {
  recordUserTransportCommand();
  const played = await lmsClient.play(firstUrl);
  if (!played.ok) {
    return lmsCallFailed("play first track", played.error);
  }
  recordQueueReplaced();
  clearRadioModeContexts();

  const added = await addUrlsSequentially(lmsClient, furtherUrls);
  return added.error === undefined
    ? ok(undefined)
    : lmsCallFailed("add further tracks", added.error);
};

const insertBehindCurrentAndJump = async (
  lmsClient: LmsClient,
  queueBeforeInsert: readonly QueueTrack[],
  firstUrl: string,
  trackUrls: readonly string[],
): Promise<InsertAndPlayResult> => {
  // Checked before inserting, or every retry would leave another stray track.
  const currentIndex = findCurrentTrackIndex(queueBeforeInsert);
  if (!currentIndex.ok) {
    return unexpectedQueue(currentIndex.error);
  }

  // All before the jump: LMS skips an unplayable first track, and later inserts would land behind the wrong one.
  const inserted = await insertUrlsBehindCurrent(lmsClient, trackUrls);
  if (inserted.error !== undefined) {
    return lmsCallFailed("insert tracks", inserted.error);
  }

  // At its playlist limit LMS drops played tracks on insert, so indexes read earlier are stale.
  const queueAfterInsert = await lmsClient.getQueue();
  if (!queueAfterInsert.ok) {
    return lmsCallFailed("read queue after insert", queueAfterInsert.error);
  }

  const insertedIndex = findInsertedTrackIndex(
    queueBeforeInsert,
    queueAfterInsert.value,
    firstUrl,
  );
  if (!insertedIndex.ok) {
    return unexpectedQueue(insertedIndex.error);
  }

  recordUserTransportCommand();
  const jumped = await lmsClient.jumpToTrack(insertedIndex.value);
  return jumped.ok
    ? ok(undefined)
    : lmsCallFailed("jump to first inserted track", jumped.error);
};

export const insertAndPlay = async (
  lmsClient: LmsClient,
  trackUrls: readonly string[],
): Promise<InsertAndPlayResult> => {
  const [firstUrl = "", ...furtherUrls] = trackUrls;

  const queue = await lmsClient.getQueue();
  if (!queue.ok) {
    return lmsCallFailed("read queue", queue.error);
  }

  return queue.value.length === 0
    ? playIntoEmptyQueue(lmsClient, firstUrl, furtherUrls)
    : insertBehindCurrentAndJump(lmsClient, queue.value, firstUrl, trackUrls);
};

export const insertTracksNext = async (
  lmsClient: LmsClient,
  trackUrls: readonly string[],
): Promise<Result<void, LmsError>> => {
  const queue = await lmsClient.getQueue();
  if (!queue.ok) {
    return queue;
  }

  // Without a current track to insert behind, the reversed inserts would not end up in the given order.
  const sendUrls =
    queue.value.length === 0 ? addUrlsSequentially : insertUrlsBehindCurrent;
  const sent = await sendUrls(lmsClient, trackUrls);
  return sent.error === undefined ? ok(undefined) : err(sent.error);
};
