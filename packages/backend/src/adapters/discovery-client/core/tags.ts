import type { TagSearchResult, TagTopTrack } from "../types.js";
import { normalizeName } from "./normalize.js";

type RankedGenre = {
  readonly name: string;
  readonly normalized: string;
  readonly tier: number;
};

type MatchKeys = {
  readonly spaced: string;
  readonly compact: string;
};

const NO_MATCH = -1;

const compactKey = (normalized: string): string => normalized.replace(/ /g, "");

const toMatchKeys = (value: string): MatchKeys => {
  const spaced = normalizeName(value);
  return { spaced, compact: compactKey(spaced) };
};

const matchTier = (name: MatchKeys, query: MatchKeys): number => {
  if (name.compact === query.compact) {
    return 0;
  }
  if (name.compact.startsWith(query.compact)) {
    return 1;
  }
  if (name.spaced.includes(` ${query.spaced}`)) {
    return 2;
  }
  if (name.compact.includes(query.compact)) {
    return 3;
  }
  return NO_MATCH;
};

const compareRanked = (a: RankedGenre, b: RankedGenre): number =>
  a.tier - b.tier ||
  a.normalized.length - b.normalized.length ||
  a.normalized.localeCompare(b.normalized);

const toGenreResult = (name: string): TagSearchResult => ({
  name,
  count: 0,
  url: `https://musicbrainz.org/search?type=genre&query=${encodeURIComponent(name)}`,
});

export const rankGenreMatches = (
  query: string,
  genres: readonly string[],
  limit: number,
): readonly TagSearchResult[] => {
  const target = toMatchKeys(query);
  if (target.compact === "") {
    return [];
  }
  const ranked: readonly RankedGenre[] = genres
    .map((name) => {
      const keys = toMatchKeys(name);
      return {
        name,
        normalized: keys.spaced,
        tier: matchTier(keys, target),
      };
    })
    .filter((genre) => genre.tier !== NO_MATCH);
  return [...ranked]
    .sort(compareRanked)
    .slice(0, limit)
    .map((genre) => toGenreResult(genre.name));
};

const trackKey = (artist: string, name: string): string =>
  `${normalizeName(artist)}\u0000${normalizeName(name)}`;

const dedupeBy = <T>(
  items: readonly T[],
  key: (item: T) => string,
): readonly T[] => {
  const keys = items.map(key);
  const firstIndexByKey: ReadonlyMap<string, number> = new Map(
    [...keys.entries()].reverse().map(([index, k]) => [k, index]),
  );
  return items.filter(
    (_, index) => firstIndexByKey.get(keys[index] ?? "") === index,
  );
};

export const toLbTagTracks = (
  recordingMbids: readonly string[],
  metadata: ReadonlyMap<
    string,
    { readonly name: string; readonly artist: string }
  >,
  limit: number,
): readonly TagTopTrack[] => {
  const tracks: readonly TagTopTrack[] = recordingMbids.flatMap((mbid) => {
    const meta = metadata.get(mbid);
    return meta === undefined
      ? []
      : [
          {
            name: meta.name,
            artist: meta.artist,
            mbid,
            url: `https://musicbrainz.org/recording/${mbid}`,
          },
        ];
  });
  return dedupeBy(tracks, (track) => trackKey(track.artist, track.name)).slice(
    0,
    limit,
  );
};

// "Trip-Hop" normalizes to one word, so a run of adjacent title words is
// compared compactly; a single word must never match by substring ("rap" vs "therapy").
const containsWholeWords = (
  spacedTitle: string,
  compactTag: string,
): boolean => {
  const words = spacedTitle.split(" ");
  return words.some((_, start) =>
    words
      .slice(start)
      .some(
        (_, offset) =>
          words.slice(start, start + offset + 1).join("") === compactTag,
      ),
  );
};

export const pickTagPlaylist = <
  T extends {
    readonly id: number;
    readonly title: string;
    readonly nbTracks: number;
  },
>(
  tag: string,
  playlists: readonly T[],
  minTracks = 20,
): T | undefined => {
  const target = compactKey(normalizeName(tag));
  if (target === "") {
    return undefined;
  }
  const bigEnough = playlists.filter(
    (playlist) => playlist.nbTracks >= minTracks,
  );
  const exact = bigEnough.find(
    (playlist) => compactKey(normalizeName(playlist.title)) === target,
  );
  if (exact !== undefined) {
    return exact;
  }
  return bigEnough
    .filter((playlist) =>
      containsWholeWords(normalizeName(playlist.title), target),
    )
    .reduce<T | undefined>(
      (best, playlist) =>
        best === undefined || playlist.nbTracks > best.nbTracks
          ? playlist
          : best,
      undefined,
    );
};

export const toDeezerTagTracks = (
  tracks: readonly {
    readonly title: string;
    readonly artistName: string;
    readonly link: string;
  }[],
  limit: number,
): readonly TagTopTrack[] =>
  dedupeBy(tracks, (track) => trackKey(track.artistName, track.title))
    .slice(0, limit)
    .map((track) => ({
      name: track.title,
      artist: track.artistName,
      url: track.link,
    }));
