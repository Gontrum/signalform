import type { QueueTrack } from "@signalform/shared";
import { getTrackUrlKey } from "./identity.js";

export type RadioUrlCounts = Readonly<Record<string, number>>;

type RadioFlagState = {
  readonly remaining: RadioUrlCounts;
  readonly flags: readonly boolean[];
};

const getCount = (counts: RadioUrlCounts, urlKey: string): number =>
  Object.hasOwn(counts, urlKey) ? (counts[urlKey] ?? 0) : 0;

const setCount = (
  counts: RadioUrlCounts,
  urlKey: string,
  count: number,
): RadioUrlCounts =>
  Object.fromEntries([
    ...Object.entries(counts).filter(([key]) => key !== urlKey),
    ...(count > 0 ? [[urlKey, count] as const] : []),
  ]);

const getPresentUrlKeys = (tracks: readonly QueueTrack[]): readonly string[] =>
  tracks.flatMap((track) => {
    const urlKey = getTrackUrlKey(track);
    return urlKey === undefined ? [] : [urlKey];
  });

const claimFromEnd = (
  state: RadioFlagState,
  track: QueueTrack,
): RadioFlagState => {
  const urlKey = getTrackUrlKey(track);
  const remaining =
    urlKey === undefined ? 0 : getCount(state.remaining, urlKey);

  if (urlKey === undefined || remaining <= 0) {
    return { remaining: state.remaining, flags: [false, ...state.flags] };
  }

  return {
    remaining: setCount(state.remaining, urlKey, remaining - 1),
    flags: [true, ...state.flags],
  };
};

const getRadioFlags = (
  tracks: readonly QueueTrack[],
  counts: RadioUrlCounts,
): readonly boolean[] =>
  tracks.reduceRight<RadioFlagState>(claimFromEnd, {
    remaining: counts,
    flags: [],
  }).flags;

const getCurrentPosition = (tracks: readonly QueueTrack[]): number =>
  tracks.find((track) => track.isCurrent)?.position ?? 0;

export const addRadioUrls = (
  counts: RadioUrlCounts,
  urlKeys: readonly string[],
): RadioUrlCounts =>
  urlKeys.reduce<RadioUrlCounts>(
    (state, urlKey) => setCount(state, urlKey, getCount(state, urlKey) + 1),
    counts,
  );

export const projectRadioQueue = (
  tracks: readonly QueueTrack[],
  counts: RadioUrlCounts,
): {
  readonly tracks: readonly QueueTrack[];
  readonly radioBoundaryIndex: number | null;
} => {
  const flags = getRadioFlags(tracks, counts);
  const firstRadioIndex = flags.indexOf(true);

  return {
    tracks: tracks.map((track, index) => ({
      ...track,
      addedBy: flags[index] === true ? ("radio" as const) : ("user" as const),
    })),
    radioBoundaryIndex: firstRadioIndex >= 0 ? firstRadioIndex : null,
  };
};

export const removeRadioTrackAtPosition = (
  preRemovalTracks: readonly QueueTrack[],
  counts: RadioUrlCounts,
  position: number,
): RadioUrlCounts => {
  const removed = projectRadioQueue(preRemovalTracks, counts).tracks.find(
    (track) => track.position === position,
  );
  const urlKey = removed === undefined ? undefined : getTrackUrlKey(removed);

  if (removed?.addedBy !== "radio" || urlKey === undefined) {
    return counts;
  }

  return setCount(counts, urlKey, getCount(counts, urlKey) - 1);
};

type RemovalFold = {
  readonly tracks: readonly QueueTrack[];
  readonly counts: RadioUrlCounts;
};

const toDescendingUniquePositions = (
  positions: readonly number[],
): readonly number[] =>
  [...new Set(positions)].sort((left, right) => right - left);

// A removed track must leave the snapshot before the next position is judged,
// or a same-URL duplicate of it keeps claiming the radio mark.
const removeFromSnapshot = (
  { tracks, counts }: RemovalFold,
  position: number,
): RemovalFold => ({
  tracks: tracks.filter((track) => track.position !== position),
  counts: removeRadioTrackAtPosition(tracks, counts, position),
});

export const removeRadioTracksAtPositions = (
  preRemovalTracks: readonly QueueTrack[],
  counts: RadioUrlCounts,
  positions: readonly number[],
): RadioUrlCounts =>
  toDescendingUniquePositions(positions).reduce<RemovalFold>(
    removeFromSnapshot,
    { tracks: preRemovalTracks, counts },
  ).counts;

export const clampRadioUrlCounts = (
  tracks: readonly QueueTrack[],
  counts: RadioUrlCounts,
): RadioUrlCounts => {
  const occurrences = addRadioUrls({}, getPresentUrlKeys(tracks));

  return Object.fromEntries(
    Object.entries(counts)
      .map(
        ([urlKey, count]) =>
          [urlKey, Math.min(count, getCount(occurrences, urlKey))] as const,
      )
      .filter(([, count]) => count > 0),
  );
};

export const getUpcomingRadioTrackIndexes = (
  tracks: readonly QueueTrack[],
  counts: RadioUrlCounts,
): readonly number[] => {
  const currentPosition = getCurrentPosition(tracks);

  return projectRadioQueue(tracks, counts)
    .tracks.filter(
      (track) => track.addedBy === "radio" && track.position > currentPosition,
    )
    .map((track) => track.position - 1)
    .sort((left, right) => right - left);
};
