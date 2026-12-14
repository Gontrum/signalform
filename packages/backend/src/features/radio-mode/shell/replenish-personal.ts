/**
 * Radio Mode — Personal radio candidate sourcing (imperative shell)
 *
 * Sources candidates for personal radio from similar artists to the rotating
 * seed and hands the final candidate list to the shared replenish pipeline.
 *
 * Imperative shell: has IO, state, and side effects. All pure decisions
 * live in the core/ modules.
 */

import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import type {
  CandidateTrack,
  ReplenishOutcome,
  ReplenishTrigger,
} from "../core/types.js";
import { DEFAULT_DIVERSITY_CONFIG } from "../core/types.js";
import { filterByDiversity } from "../core/diversity-service.js";
import {
  buildRecentTrackKey,
  filterRecentCandidates,
  pickSpreadSimilarArtists,
  shuffleWithRandom,
} from "../core/replenish.js";
import {
  getRadioQueueState,
  incrementPersonalRadioCycle,
} from "./radio-state.js";
import type { PersonalRadioContext } from "./radio-state.js";
import { runReplenishPipeline } from "./replenish-pipeline.js";
import type { ReplenishPipelineDeps } from "./replenish-pipeline.js";
import { skippedUnavailableOutcome } from "./emit-helpers.js";

export type ReplenishPersonalDeps = ReplenishPipelineDeps & {
  readonly discoveryClient: DiscoveryClient;
};

export const replenishPersonalRadioQueue = async (
  deps: ReplenishPersonalDeps,
  context: PersonalRadioContext,
  trigger: ReplenishTrigger,
  marksGeneration: number,
): Promise<ReplenishOutcome> => {
  const { discoveryClient, logger, io, playerId } = deps;
  const { username, seedArtists, cycle } = context;

  if (seedArtists.length === 0) {
    return { status: "skipped", reason: "no-candidates" };
  }

  // Rotate through seed artists by cycle
  const seedArtist = seedArtists[cycle % seedArtists.length]!;

  // Get similar artists for this seed
  const similarResult = await discoveryClient.getSimilarArtists(seedArtist, 20);
  if (!similarResult.ok) {
    if (similarResult.error.type === "CircuitOpenError") {
      return skippedUnavailableOutcome(io, playerId);
    }
    logger.warn("Personal Radio: artist.getSimilar failed", {
      event: "radio.personal_discovery_failed",
      trigger,
      username,
      seedArtist,
      cycle,
      error: similarResult.error,
    });
    return { status: "skipped", reason: "discovery-unavailable" };
  }

  // Pick up to 4 similar artists (spread across the similar list by index)
  const pickedSimilar = pickSpreadSimilarArtists(
    similarResult.value.map((a) => a.name),
    4,
  );

  // Fetch top tracks for each picked artist
  const trackResults = await Promise.all(
    pickedSimilar.map((name) => discoveryClient.getArtistTopTracks(name, 8)),
  );

  // Partial fetch failures are tolerated — but when every fetch failed with
  // the circuit open, discovery is down and the circuit branch applies.
  if (
    trackResults.length > 0 &&
    trackResults.every((r) => !r.ok && r.error.type === "CircuitOpenError")
  ) {
    return skippedUnavailableOutcome(io, playerId);
  }

  const allTracks = trackResults.flatMap((r) => (r.ok ? r.value : []));

  if (allTracks.length === 0) {
    return { status: "skipped", reason: "no-candidates" };
  }

  // Exclude recently played (get recent tracks, build exclusion set)
  const recentResult = await discoveryClient.getUserRecentTracks(username, 30);
  const recentKeys = new Set(
    recentResult.ok
      ? recentResult.value.map((t) => buildRecentTrackKey(t.artist, t.name))
      : [],
  );

  const candidates: readonly CandidateTrack[] = filterRecentCandidates(
    allTracks,
    recentKeys,
  ).map((t) => ({ name: t.name, artist: t.artist, match: 1, url: t.url }));

  if (candidates.length === 0) {
    return { status: "skipped", reason: "no-candidates" };
  }

  const shuffled = shuffleWithRandom(candidates, Math.random);

  const diversityFiltered = filterByDiversity(
    shuffled,
    getRadioQueueState().recentArtists,
    DEFAULT_DIVERSITY_CONFIG,
  );

  if (diversityFiltered.length === 0) {
    return { status: "skipped", reason: "no-candidates" };
  }

  return runReplenishPipeline(deps, {
    candidates: diversityFiltered,
    trigger,
    marksGeneration,
    logContext: { username, seedArtist, cycle },
    onCommit: incrementPersonalRadioCycle,
    refreshFailureError: "Queue refresh failed after personal radio add",
  });
};
