import type {
  LbSimilarArtist,
  LbTopRecording,
} from "../../listenbrainz-client/index.js";
import type { RecommendedTrack } from "../types.js";
import { normalizeName } from "./normalize.js";
import { recordingKey } from "./results.js";
import { recordingUrl } from "./user-stats.js";

type CountedRecording = {
  readonly recording: LbTopRecording;
  readonly listenCount: number;
  readonly sortKey: string;
};

const byCountDescThenKey = (a: CountedRecording, b: CountedRecording): number =>
  b.listenCount - a.listenCount || a.sortKey.localeCompare(b.sortKey);

const mbidKey = (recording: LbTopRecording): string => `mbid:${recording.mbid}`;

const firstIndexPerKey = (
  keys: readonly string[],
): ReadonlyMap<string, number> =>
  new Map([...keys.entries()].reverse().map(([index, key]) => [key, index]));

// Ascending by count with later duplicates first, so the Map's last write per
// key is the highest count and, on a tie, the first occurrence.
const winnerPerKey = (
  recordings: readonly LbTopRecording[],
  keys: readonly string[],
): ReadonlyMap<string, LbTopRecording> =>
  new Map(
    [...recordings.entries()]
      .sort(
        ([indexA, a], [indexB, b]) =>
          a.listenCount - b.listenCount || indexB - indexA,
      )
      .map(([index, recording]) => [keys[index] ?? "", recording]),
  );

const dedupeByRecording = (
  recordings: readonly LbTopRecording[],
): readonly CountedRecording[] => {
  const keys = recordings.map(mbidKey);
  const firstIndex = firstIndexPerKey(keys);
  const winners = winnerPerKey(recordings, keys);
  return keys.flatMap((key, index) => {
    const recording = winners.get(key);
    return firstIndex.get(key) !== index || recording === undefined
      ? []
      : [
          {
            recording,
            listenCount: recording.listenCount,
            sortKey: recordingKey(recording.artist, recording.name),
          },
        ];
  });
};

export const recommendedTracksFromSimilarArtists = (
  recordings: readonly LbTopRecording[],
  limit: number,
): readonly RecommendedTrack[] =>
  [...dedupeByRecording(recordings)]
    .sort(byCountDescThenKey)
    .slice(0, Math.max(0, limit))
    .map(({ recording }) => ({
      name: recording.name,
      artist: recording.artist,
      url: recordingUrl(recording.artist, recording.name, recording.mbid),
    }));

export type SeedSimilarArtists = {
  readonly seed: string;
  readonly similar: readonly LbSimilarArtist[];
};

type RankedCandidate = {
  readonly artist: LbSimilarArtist;
  readonly key: string;
  readonly rank: number;
  readonly seedIndex: number;
};

const artistKey = (artist: LbSimilarArtist): string =>
  artist.mbid !== ""
    ? `mbid:${artist.mbid}`
    : `name:${normalizeName(artist.name)}`;

const rankWithinSeed =
  (seedNames: ReadonlySet<string>) =>
  (
    { similar }: SeedSimilarArtists,
    seedIndex: number,
  ): readonly RankedCandidate[] =>
    similar
      .filter((artist) => {
        const name = normalizeName(artist.name);
        return name !== "" && !seedNames.has(name);
      })
      .sort((a, b) => b.score - a.score)
      .map((artist, rank) => ({
        artist,
        key: artistKey(artist),
        rank,
        seedIndex,
      }));

const byRankThenSeed = (a: RankedCandidate, b: RankedCandidate): number =>
  a.rank - b.rank || a.seedIndex - b.seedIndex;

const keepFirstPerKey = (
  candidates: readonly RankedCandidate[],
): readonly RankedCandidate[] => {
  const firstIndexByKey: ReadonlyMap<string, number> = new Map(
    [...candidates.entries()].reverse().map(([index, { key }]) => [key, index]),
  );
  return candidates.filter(
    ({ key }, index) => firstIndexByKey.get(key) === index,
  );
};

export const selectFallbackArtists = (
  seeds: readonly SeedSimilarArtists[],
  limit: number,
): readonly LbSimilarArtist[] => {
  const seedNames: ReadonlySet<string> = new Set(
    seeds.map(({ seed }) => normalizeName(seed)),
  );
  const candidates = [...seeds.flatMap(rankWithinSeed(seedNames))].sort(
    byRankThenSeed,
  );
  return keepFirstPerKey(candidates)
    .slice(0, Math.max(0, Math.floor(limit)))
    .map(({ artist }) => artist);
};
