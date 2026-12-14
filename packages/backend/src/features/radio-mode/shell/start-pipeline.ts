/**
 * Radio Mode — Shared start pipeline (imperative shell)
 *
 * The candidate→playable-URL resolution and play/queue tail shared by every
 * "Start" flow (genre, loved, personal radio): search LMS for each discovery
 * candidate, keep the quality-aware best match per candidate up to a cap,
 * then play the first URL and enqueue the rest.
 *
 * Imperative shell: has IO. All pure decisions (artist matching, quality-aware
 * URL selection) live in ../core/track-selection.ts.
 */

import type { Result } from "@signalform/shared";
import type {
  LmsClient,
  LmsError,
} from "../../../adapters/lms-client/index.js";
import { recordUserTransportCommand } from "../../../infrastructure/transport-commands.js";
import {
  artistMatches,
  hasReachedArtistCap,
  selectBestTrackUrl,
} from "../core/track-selection.js";
import { addToSlidingWindow } from "../core/diversity-service.js";
import { getTrackUrlKey } from "../core/identity.js";
import { addRadioUrls } from "../core/radio-urls.js";
import { DEFAULT_DIVERSITY_CONFIG } from "../core/types.js";
import {
  clampRadioUrlsToQueue,
  clearRadioModeContexts,
  getRadioMarks,
  setRadioMarks,
} from "./radio-state.js";

export type StartPipelineDeps = {
  readonly lmsClient: LmsClient;
};

/** Minimal candidate shape needed to search LMS and match results. */
type StartPipelineCandidate = {
  readonly artist: string;
  readonly name: string;
};

export type ResolvePlayableUrlsOptions = {
  readonly maxPerArtist?: number;
};

type ResolvedTracks = {
  readonly urls: readonly string[];
  readonly artists: readonly string[];
};

const hasSameUrlKey = (urls: readonly string[], candidate: string): boolean =>
  urls.some(
    (url) => getTrackUrlKey({ url }) === getTrackUrlKey({ url: candidate }),
  );

// Sequential: stops searching LMS as soon as `maxTracks` URLs are accepted.
export const resolvePlayableUrls = async (
  deps: StartPipelineDeps,
  candidates: readonly StartPipelineCandidate[],
  maxTracks: number,
  options?: ResolvePlayableUrlsOptions,
): Promise<{
  readonly playableUrls: readonly string[];
  readonly artists: readonly string[];
}> => {
  const { lmsClient } = deps;
  const maxPerArtist = options?.maxPerArtist;

  const { urls, artists } = await candidates.reduce<Promise<ResolvedTracks>>(
    async (accPromise, track) => {
      const acc = await accPromise;
      if (acc.urls.length >= maxTracks) {
        return acc;
      }
      if (hasReachedArtistCap(acc.artists, track.artist, maxPerArtist)) {
        return acc;
      }
      const searchResult = await lmsClient.search(
        `${track.artist} ${track.name}`,
      );
      if (!searchResult.ok || searchResult.value.tracks.length === 0) {
        return acc;
      }
      const matching = searchResult.value.tracks.filter((r) =>
        artistMatches(r.artist, track.artist),
      );
      const best = selectBestTrackUrl(matching).url;
      if (best === undefined || hasSameUrlKey(acc.urls, best)) {
        return acc;
      }
      return {
        urls: [...acc.urls, best],
        artists: [...acc.artists, track.artist],
      };
    },
    Promise.resolve({ urls: [], artists: [] }),
  );

  return { playableUrls: urls, artists };
};

// Recorded before the LMS play command so a queue emit racing the start already projects these tracks as radio.
export const recordRadioStart = (
  playableUrls: readonly string[],
  artists?: readonly string[],
): void =>
  setRadioMarks({
    radioUrlCounts: addRadioUrls(
      {},
      playableUrls.flatMap((url) => {
        const urlKey = getTrackUrlKey({ url });
        return urlKey === undefined ? [] : [urlKey];
      }),
    ),
    recentArtists: (artists ?? []).reduce<readonly string[]>(
      (window, artist) =>
        addToSlidingWindow(window, artist, DEFAULT_DIVERSITY_CONFIG.windowSize),
      [],
    ),
  });

export const clampRadioUrlsToLmsQueue = async (
  lmsClient: LmsClient,
): Promise<void> => {
  const queueResult = await lmsClient.getQueue();
  if (queueResult.ok) {
    clampRadioUrlsToQueue(queueResult.value);
  }
};

/**
 * Plays the first URL, then adds the rest to the queue sequentially.
 */
export const playAndQueue = async (
  deps: StartPipelineDeps,
  playableUrls: readonly string[],
  artists?: readonly string[],
): Promise<Result<void, LmsError>> => {
  const { lmsClient } = deps;
  recordUserTransportCommand();
  const previousMarks = getRadioMarks();
  recordRadioStart(playableUrls, artists);
  const playResult = await lmsClient.play(playableUrls[0]!);
  if (!playResult.ok) {
    setRadioMarks(previousMarks);
    return playResult;
  }
  clearRadioModeContexts();

  const allAdded = await playableUrls
    .slice(1)
    .reduce<Promise<boolean>>(async (prev, url) => {
      const addedSoFar = await prev;
      const addResult = await lmsClient.addToQueue(url);
      return addedSoFar && addResult.ok;
    }, Promise.resolve(true));
  if (!allAdded) {
    await clampRadioUrlsToLmsQueue(lmsClient);
  }
  return playResult;
};
