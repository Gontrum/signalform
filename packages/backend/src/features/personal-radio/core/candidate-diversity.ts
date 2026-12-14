import { normalizeArtist } from "../../../infrastructure/normalizeArtist.js";

const artistKey = (name: string): string => normalizeArtist(name).trim();

const isFirstOccurrence = (
  key: string,
  index: number,
  keys: readonly string[],
): boolean => keys.indexOf(key) === index;

export const dedupeArtistNames = (
  names: readonly string[],
): readonly string[] => {
  const keys = names.map(artistKey);
  return names.filter((_, index) =>
    isFirstOccurrence(keys[index] ?? "", index, keys),
  );
};

const groupByArtist = <T extends { readonly artist: string }>(
  tracks: readonly T[],
): readonly (readonly T[])[] => {
  const keys = tracks.map((track) => artistKey(track.artist));
  return keys
    .filter(isFirstOccurrence)
    .map((artist) => tracks.filter((_, index) => keys[index] === artist));
};

const longestGroupLength = <T>(groups: readonly (readonly T[])[]): number =>
  groups.reduce((longest, group) => Math.max(longest, group.length), 0);

const takeRound = <T>(
  groups: readonly (readonly T[])[],
  round: number,
): readonly T[] => groups.flatMap((group) => group.slice(round, round + 1));

export const interleaveByArtist = <T extends { readonly artist: string }>(
  tracks: readonly T[],
): readonly T[] => {
  const groups = groupByArtist(tracks);
  return Array.from({ length: longestGroupLength(groups) }, (_, round) =>
    takeRound(groups, round),
  ).flat();
};
