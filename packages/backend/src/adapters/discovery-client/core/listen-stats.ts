import type { LbListen } from "../../listenbrainz-client/index.js";
import type { DiscoveryPeriod, UserTopArtist, UserTopTrack } from "../types.js";
import { normalizeName } from "./normalize.js";
import { recordingKey } from "./results.js";
import { artistUrl, recordingUrl } from "./user-stats.js";

const DAY_SECONDS = 24 * 60 * 60;

const PERIOD_DAYS: Readonly<
  Record<Exclude<DiscoveryPeriod, "overall">, number>
> = {
  "7day": 7,
  "1month": 30,
  "3month": 90,
  "6month": 180,
  "12month": 365,
};

export const periodStartSeconds = (
  period: DiscoveryPeriod | undefined,
  nowSeconds: number,
): number | undefined =>
  period === undefined || period === "overall"
    ? undefined
    : nowSeconds - PERIOD_DAYS[period] * DAY_SECONDS;

const listensInPeriod = (
  listens: readonly LbListen[],
  period: DiscoveryPeriod | undefined,
  nowSeconds: number,
): readonly LbListen[] => {
  const start = periodStartSeconds(period, nowSeconds);
  return start === undefined
    ? listens
    : listens.filter((listen) => listen.listenedAt >= start);
};

const compareKeys = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

const groupBy = <T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): readonly (readonly T[])[] => {
  const sorted = items
    .map((item) => ({ key: keyOf(item), item }))
    .filter((entry) => entry.key !== "")
    .sort((a, b) => compareKeys(a.key, b.key));
  const starts = sorted.flatMap((entry, index) =>
    index === 0 || sorted[index - 1]?.key !== entry.key ? [index] : [],
  );
  return starts.map((start, index) =>
    sorted
      .slice(start, starts[index + 1] ?? sorted.length)
      .map((entry) => entry.item),
  );
};

const mostFrequent = <T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): T | undefined =>
  groupBy(items, keyOf).reduce<readonly T[] | undefined>(
    (best, group) =>
      best === undefined || group.length > best.length ? group : best,
    undefined,
  )?.[0];

const fallbackKey = (value: string): string => value.trim().toLowerCase();

const artistKey = (artist: string): string =>
  normalizeName(artist) || fallbackKey(artist);

const trackKey = (listen: LbListen): string => {
  if (listen.recordingMbid !== undefined && listen.recordingMbid !== "") {
    return `mbid:${listen.recordingMbid}`;
  }
  const normalized = recordingKey(listen.artist, listen.track);
  if (normalized !== "") {
    return normalized;
  }
  const artist = fallbackKey(listen.artist);
  const track = fallbackKey(listen.track);
  return artist === "" || track === "" ? "" : `raw:${artist}\u0000${track}`;
};

const byPlaycountThenName = <
  T extends { readonly playcount: number; readonly name: string },
>(
  a: T,
  b: T,
): number => b.playcount - a.playcount || a.name.localeCompare(b.name);

const topN = <T extends { readonly playcount: number; readonly name: string }>(
  items: readonly T[],
  limit: number,
): readonly T[] =>
  [...items].sort(byPlaycountThenName).slice(0, Math.max(0, limit));

const toTopArtist = (group: readonly LbListen[]): UserTopArtist | undefined => {
  const name = mostFrequent(group, (listen) => listen.artist)?.artist;
  return name === undefined
    ? undefined
    : { name, playcount: group.length, url: artistUrl(name) };
};

const toTopTrack = (group: readonly LbListen[]): UserTopTrack | undefined => {
  const spelling = mostFrequent(
    group,
    (listen) =>
      `${normalizeName(listen.artist)}\u0000${normalizeName(listen.track)}`,
  );
  if (spelling === undefined) {
    return undefined;
  }
  const mbid = group.find(
    (listen) =>
      listen.recordingMbid !== undefined && listen.recordingMbid !== "",
  )?.recordingMbid;
  return {
    name: spelling.track,
    artist: spelling.artist,
    mbid,
    playcount: group.length,
    url: recordingUrl(spelling.artist, spelling.track, mbid),
  };
};

const isDefined = <T>(value: T | undefined): value is T => value !== undefined;

export const topArtistsFromListens = (
  listens: readonly LbListen[],
  period: DiscoveryPeriod | undefined,
  nowSeconds: number,
  limit: number,
): readonly UserTopArtist[] =>
  topN(
    groupBy(listensInPeriod(listens, period, nowSeconds), (listen) =>
      artistKey(listen.artist),
    )
      .map(toTopArtist)
      .filter(isDefined),
    limit,
  );

export const topTracksFromListens = (
  listens: readonly LbListen[],
  period: DiscoveryPeriod | undefined,
  nowSeconds: number,
  limit: number,
): readonly UserTopTrack[] =>
  topN(
    groupBy(listensInPeriod(listens, period, nowSeconds), trackKey)
      .map(toTopTrack)
      .filter(isDefined),
    limit,
  );
