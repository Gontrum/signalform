/**
 * Radio Mode — Shared replenish pipeline (imperative shell)
 *
 * The single queue-facing pipeline behind all replenish modes (generic,
 * genre, personal comfort, personal discovery). Callers do candidate
 * sourcing/filtering per mode and hand the final candidate list to
 * `runReplenishPipeline`, which performs: queue snapshot, dedup key sets,
 * optional queue-freshness re-check, the LMS search + addToQueue batch loop,
 * playback status advance, sliding-window update, queue refresh, and the
 * PLAYER_QUEUE_UPDATED emit. Each added URL is marked radio the moment its
 * addToQueue succeeds, so the mark survives any later abort of the pipeline.
 * A run whose marks were wiped or replaced meanwhile (queue clear, radio
 * disable, queue replacement, radio start) stops adding and recording and
 * reports `superseded`.
 *
 * Imperative shell: has IO, state, and side effects. All pure decisions
 * live in ../core/replenish.ts.
 */

import type {
  LmsClient,
  SearchResult,
} from "../../../adapters/lms-client/index.js";
import type { TypedSocketIOServer } from "../../../infrastructure/websocket/index.js";
import type {
  CandidateTrack,
  RadioAcc,
  ReplenishOutcome,
  ReplenishTrigger,
} from "../core/types.js";
import { DEFAULT_DIVERSITY_CONFIG } from "../core/types.js";
import {
  addToSlidingWindow,
  filterByDiversity,
} from "../core/diversity-service.js";
import {
  acceptIntoBatch,
  buildQueueKeySets,
  computeRepeatKey,
  computeTargetBatchSize,
  evaluateCandidateForBatch,
  findAdvanceIndex,
  shuffleWithRandom,
} from "../core/replenish.js";
import {
  artistMatches,
  buildRadioSearchQueries,
  selectBestTrackUrl,
} from "../core/track-selection.js";
import { getTrackUrlKey } from "../core/identity.js";
import {
  annotateRadioQueueTracks,
  getRadioMarksGeneration,
  getRadioQueueState,
  recordRadioUrls,
  setRadioRecentArtists,
} from "./radio-state.js";
import { emitQueueUpdated } from "./emit-helpers.js";

/** Minimal shape needed to build a diversity-filtered candidate list. */
type CandidateSourceTrack = {
  readonly name: string;
  readonly artist: string;
  readonly url: string;
};

/**
 * Shuffles a mode's raw candidate source tracks (discovery tag/loved/top-track
 * results), maps them to `CandidateTrack`, and filters against the current
 * artist diversity window — shared by the genre, loved, and personal
 * candidate-sourcing paths.
 */
export const shuffleAndFilterByDiversity = (
  tracks: readonly CandidateSourceTrack[],
): readonly CandidateTrack[] => {
  const shuffled = shuffleWithRandom(tracks, Math.random);
  const candidates: readonly CandidateTrack[] = shuffled.map((t) => ({
    name: t.name,
    artist: t.artist,
    match: 1,
    url: t.url,
  }));

  return filterByDiversity(
    candidates,
    getRadioQueueState().recentArtists,
    DEFAULT_DIVERSITY_CONFIG,
  );
};

export type Logger = {
  readonly info: (
    msg: string,
    meta?: Readonly<Record<string, unknown>>,
  ) => void;
  readonly warn: (
    msg: string,
    meta?: Readonly<Record<string, unknown>>,
  ) => void;
  readonly error: (
    msg: string,
    meta?: Readonly<Record<string, unknown>>,
  ) => void;
};

export type ReplenishPipelineDeps = {
  readonly lmsClient: LmsClient;
  readonly logger: Logger;
  readonly io: TypedSocketIOServer;
  readonly playerId: string;
};

export type ReplenishPipelineInput = {
  /** Final candidate list — already shuffled, filtered, and seed-excluded per mode. */
  readonly candidates: readonly CandidateTrack[];
  readonly trigger: ReplenishTrigger;
  /** Marks generation captured when the replenish took the processing guard, before any discovery fetch. */
  readonly marksGeneration: number;
  /** Extra fields merged into every pipeline log call (e.g. seedArtist/seedTitle). */
  readonly logContext?: Readonly<Record<string, unknown>>;
  /** Mode commit hook (page/cycle counter) — called with the sliding-window write on success. */
  readonly onCommit?: () => void;
  /**
   * Re-check for radio mode being disabled mid-flight (generic path only).
   * Returns the outcome to surface when disabled, or null to continue.
   */
  readonly checkDisabled?: () => ReplenishOutcome | null;
  /** Queue-end-only freshness re-check → `queue-refilled` skip (generic path only). */
  readonly recheckQueueFreshness?: boolean;
  /** Overrides the outcome error string when the post-add queue refresh fails. */
  readonly refreshFailureError?: string;
};

const advanceToTrack = async (
  { lmsClient, logger }: ReplenishPipelineDeps,
  trackIndex: number,
  logContext: Readonly<Record<string, unknown>>,
): Promise<void> => {
  // From stop, LMS resume() replays the finished track and nextTrack() can wrap to index 0.
  const jumpResult = await lmsClient.jumpToTrack(trackIndex);
  if (!jumpResult.ok) {
    logger.warn(
      "Radio: could not advance to first radio track — player remains stopped",
      {
        event: "radio.auto_advance_failed",
        trackIndex,
        error: jumpResult.error,
        ...logContext,
      },
    );
    return;
  }
  logger.info("Radio: advanced to first radio track after stop", {
    event: "radio.auto_advanced",
    trackIndex,
    ...logContext,
  });
};

export const runReplenishPipeline = async (
  deps: ReplenishPipelineDeps,
  input: ReplenishPipelineInput,
): Promise<ReplenishOutcome> => {
  const { lmsClient, logger, io, playerId } = deps;
  const { candidates, trigger, marksGeneration } = input;
  const logContext = input.logContext ?? {};
  // The marks were wiped or replaced since this run began: the queue it was filling is gone.
  const isSuperseded = (): boolean =>
    getRadioMarksGeneration() !== marksGeneration;
  const standDownOutcome = (): ReplenishOutcome | null => {
    const disabled = input.checkDisabled?.() ?? null;
    if (disabled !== null || !isSuperseded()) {
      return disabled;
    }
    logger.info("Radio: replenish stopped because the queue was replaced", {
      event: "radio.replenish_superseded",
      trigger,
      ...logContext,
    });
    return { status: "skipped", reason: "superseded" };
  };

  const stoodDownOnEntry = standDownOutcome();
  if (stoodDownOnEntry !== null) {
    return stoodDownOnEntry;
  }

  // Capture pre-radio queue snapshot for repeat protection. LMS keeps
  // previously played tracks in the queue even after mode→stop, so we measure
  // BEFORE adding radio tracks.
  const preRadioQueueResult = await lmsClient.getQueue();
  if (!preRadioQueueResult.ok || preRadioQueueResult.value === undefined) {
    const queueFetchError = preRadioQueueResult.ok
      ? "Unknown queue fetch failure"
      : (preRadioQueueResult.error?.message ?? "Unknown queue fetch failure");
    logger.warn(
      "Radio: could not get pre-radio queue length — replenish aborted",
      {
        event: "radio.queue_length_fetch_failed",
        trigger,
        error: queueFetchError,
        ...logContext,
      },
    );
    return {
      status: "failed",
      reason: "queue-fetch-failed",
      error: queueFetchError,
    };
  }
  const preRadioQueueLength = preRadioQueueResult.value.length;
  const { repeatKeys: queuedTrackRepeatKeys, urlKeys: queuedTrackUrlKeys } =
    buildQueueKeySets(preRadioQueueResult.value);

  const disabledAfterQueueSnapshot = standDownOutcome();
  if (disabledAfterQueueSnapshot !== null) {
    return disabledAfterQueueSnapshot;
  }

  if (input.recheckQueueFreshness === true && trigger === "queue-end") {
    const queueFreshnessResult = await lmsClient.getQueue();
    if (
      queueFreshnessResult.ok &&
      queueFreshnessResult.value !== undefined &&
      queueFreshnessResult.value.length > preRadioQueueLength
    ) {
      logger.info(
        "Radio: queue-end replenish skipped because queue was refilled",
        {
          event: "radio.queue_refilled_before_replenish",
          trigger,
          preRadioQueueLength,
          refreshedQueueLength: queueFreshnessResult.value.length,
          ...logContext,
        },
      );
      return { status: "skipped", reason: "queue-refilled" };
    }
  }

  // Search LMS for each candidate and add to queue (sequential — avoids
  // overwhelming LMS). Process ALL candidates until the batch is full.
  const targetBatchSize = computeTargetBatchSize(trigger);

  const { artists: addedArtists } = await candidates.reduce(
    async (accPromise: Promise<RadioAcc>, candidate): Promise<RadioAcc> => {
      const acc = await accPromise;
      const disabledDuringBatch = input.checkDisabled?.() ?? null;
      if (disabledDuringBatch !== null || isSuperseded()) {
        return acc;
      }

      // Batch is full — skip remaining candidates
      if (acc.artists.length >= targetBatchSize) {
        return acc;
      }

      // Skip if artist already added in this batch (NFD-normalized bidirectional
      // match) — checked BEFORE searching LMS so duplicates cost no searches.
      if (acc.artists.some((added) => artistMatches(added, candidate.artist))) {
        logger.info(
          "Radio: skipping duplicate artist in batch — artist already queued in this batch",
          {
            event: "radio.duplicate_artist_skipped",
            trigger,
            artist: candidate.artist,
            title: candidate.name,
            ...logContext,
          },
        );
        return acc;
      }

      const queryResults = await buildRadioSearchQueries(
        candidate.artist,
        candidate.name,
      ).reduce<Promise<readonly SearchResult[]>>(
        async (resultPromise, query) => {
          const previousResults = await resultPromise;
          if (previousResults.length > 0) {
            return previousResults;
          }

          const searchResult = await lmsClient.search(query);
          if (!searchResult.ok || searchResult.value.tracks.length === 0) {
            return [];
          }

          return searchResult.value.tracks.filter((r) =>
            artistMatches(r.artist, candidate.artist),
          );
        },
        Promise.resolve([] as readonly SearchResult[]),
      );
      if (queryResults.length === 0) {
        logger.warn("Radio: track not found in LMS — skipped", {
          event: "radio.track_not_found",
          trigger,
          artist: candidate.artist,
          title: candidate.name,
          ...logContext,
        });
        return acc;
      }

      // Select best quality track using source hierarchy scoring + tie-breaking
      const selectResult = selectBestTrackUrl(queryResults);
      if (selectResult.selectionError !== undefined) {
        logger.warn(
          "Radio: source hierarchy selection failed — using fallback lossless/bitrate comparison",
          {
            event: "radio.source_hierarchy_fallback",
            trigger,
            artist: candidate.artist,
            title: candidate.name,
            selectionError: selectResult.selectionError.type,
            selectionMessage: selectResult.selectionError.message,
            ...logContext,
          },
        );
      }
      const bestUrl = selectResult.url;
      const bestUrlKey = getTrackUrlKey({ url: bestUrl });
      if (bestUrl === undefined || bestUrlKey === undefined) {
        logger.warn("Radio: could not determine best track URL — skipped", {
          event: "radio.no_best_url",
          trigger,
          artist: candidate.artist,
          title: candidate.name,
          ...logContext,
        });
        return acc;
      }

      const repeatKey = computeRepeatKey(queryResults, bestUrl, candidate);
      const verdict = evaluateCandidateForBatch({
        acc,
        queuedRepeatKeys: queuedTrackRepeatKeys,
        queuedUrlKeys: queuedTrackUrlKeys,
        candidateArtist: candidate.artist,
        repeatKey,
        urlKey: bestUrlKey,
      });
      // Unreachable: the intra-batch artist check ran before the LMS search
      // against the same accumulator. Kept for verdict exhaustiveness.
      if (verdict === "batch-artist-duplicate") {
        return acc;
      }
      if (verdict === "recent-duplicate") {
        logger.info("Radio: skipping recent duplicate track", {
          event: "radio.recent_duplicate_skipped",
          trigger,
          artist: candidate.artist,
          title: candidate.name,
          ...logContext,
        });
        return acc;
      }
      if (verdict === "batch-url-duplicate") {
        logger.warn(
          "Radio: skipping duplicate URL — track already in queue batch",
          {
            event: "radio.duplicate_url_skipped",
            trigger,
            artist: candidate.artist,
            title: candidate.name,
            url: bestUrl,
            ...logContext,
          },
        );
        return acc;
      }

      if (isSuperseded()) {
        return acc;
      }
      const addResult = await lmsClient.addToQueue(bestUrl);
      if (isSuperseded()) {
        return acc;
      }
      if (!addResult.ok) {
        logger.warn("Radio: addToQueue failed — skipped", {
          event: "radio.add_to_queue_failed",
          trigger,
          artist: candidate.artist,
          title: candidate.name,
          error: addResult.error,
          ...logContext,
        });
        return acc;
      }
      recordRadioUrls([bestUrlKey]);

      logger.info("Radio: track added to queue", {
        event: "radio.track_queued",
        trigger,
        artist: candidate.artist,
        title: candidate.name,
        ...logContext,
      });
      return acceptIntoBatch(acc, candidate.artist, bestUrlKey, repeatKey);
    },
    Promise.resolve({
      artists: [] as readonly string[],
      urls: [] as readonly string[],
      trackKeys: [] as readonly string[],
    }),
  );

  const stoodDownAfterBatch = standDownOutcome();
  if (stoodDownAfterBatch !== null) {
    return stoodDownAfterBatch;
  }

  if (addedArtists.length === 0) {
    logger.warn("Radio: no tracks could be added to queue", {
      event: "radio.batch_empty",
      trigger,
      ...logContext,
    });
    return { status: "skipped", reason: "batch-empty" };
  }

  const currentStatusResult = await lmsClient.getStatus();
  const stoodDownBeforeAdvance = standDownOutcome();
  if (stoodDownBeforeAdvance !== null) {
    return stoodDownBeforeAdvance;
  }
  if (!currentStatusResult.ok) {
    logger.warn(
      "Radio: could not check player status for auto-advance — skipping",
      {
        event: "radio.status_check_failed",
        trigger,
        error: currentStatusResult.error,
        ...logContext,
      },
    );
  } else if (currentStatusResult.value?.mode === "stop") {
    const stoppedQueueResult = await lmsClient.getQueue();
    const stoodDownBeforeJump = standDownOutcome();
    if (stoodDownBeforeJump !== null) {
      return stoodDownBeforeJump;
    }
    if (!stoppedQueueResult.ok) {
      logger.warn(
        "Radio: could not fetch queue for auto-advance — player remains stopped",
        {
          event: "radio.auto_advance_failed",
          trigger,
          error: stoppedQueueResult.error,
          ...logContext,
        },
      );
    } else {
      const advanceIndex = findAdvanceIndex(
        preRadioQueueResult.value,
        stoppedQueueResult.value,
      );
      if (advanceIndex !== undefined) {
        await advanceToTrack(deps, advanceIndex, { trigger, ...logContext });
      }
    }
  }

  const stoodDownBeforeCommit = standDownOutcome();
  if (stoodDownBeforeCommit !== null) {
    return stoodDownBeforeCommit;
  }

  // Update sliding window state + commit mode counters
  const nextRecentArtists = addedArtists.reduce(
    (window, artist) =>
      addToSlidingWindow(window, artist, DEFAULT_DIVERSITY_CONFIG.windowSize),
    getRadioQueueState().recentArtists,
  );
  setRadioRecentArtists(nextRecentArtists);
  input.onCommit?.();

  // Fetch updated queue and emit player.queue.updated
  const queueResult = await lmsClient.getQueue();
  if (!queueResult.ok || queueResult.value === undefined) {
    const queueRefreshError = queueResult.ok
      ? "Unknown queue refresh failure"
      : (queueResult.error?.message ?? "Unknown queue refresh failure");
    logger.warn(
      "Radio: could not fetch updated queue — replenish failed after add",
      {
        event: "radio.queue_fetch_failed",
        trigger,
        error: queueRefreshError,
        ...logContext,
      },
    );
    return {
      status: "failed",
      reason: "queue-fetch-failed",
      error: input.refreshFailureError ?? queueRefreshError,
    };
  }

  const stoodDownBeforeEmit = standDownOutcome();
  if (stoodDownBeforeEmit !== null) {
    return stoodDownBeforeEmit;
  }

  const queueProjection = annotateRadioQueueTracks(queueResult.value);
  emitQueueUpdated(io, playerId, queueProjection);

  logger.info("Radio replenish succeeded", {
    event: "radio.replenish_succeeded",
    trigger,
    tracksAdded: addedArtists.length,
    radioBoundaryIndex: queueProjection.radioBoundaryIndex,
    ...logContext,
  });

  return {
    status: "success",
    tracksAdded: addedArtists.length,
  };
};
