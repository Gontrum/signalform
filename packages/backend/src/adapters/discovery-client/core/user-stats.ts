import type {
  DiscoveryPeriod,
  RecommendedTrack,
  UserLovedTrack,
  UserRecentTrack,
  UserTopArtist,
  UserTopTrack,
} from "../types.js";
import type {
  LbCfRecommendation,
  LbListen,
  LbLovedRecording,
  LbRecordingMetadata,
  LbStatsRange,
  LbUserTopArtist,
  LbUserTopRecording,
} from "../../listenbrainz-client/index.js";
import { byScoreDesc } from "./mappers.js";
import { recordingKey } from "./results.js";

const RANGE_BY_PERIOD: Readonly<Record<DiscoveryPeriod, LbStatsRange>> = {
  "7day": "week",
  "1month": "month",
  "3month": "quarter",
  "6month": "half_yearly",
  "12month": "year",
  overall: "all_time",
};

export const periodToLbRange = (period?: DiscoveryPeriod): LbStatsRange =>
  period === undefined ? "all_time" : RANGE_BY_PERIOD[period];

const lbSearchUrl = (term: string, type: "artist" | "track"): string =>
  `https://listenbrainz.org/search/?search_term=${encodeURIComponent(term)}&search_type=${type}`;

export const artistUrl = (name: string, mbid?: string): string =>
  mbid === undefined || mbid === ""
    ? lbSearchUrl(name, "artist")
    : `https://musicbrainz.org/artist/${mbid}`;

export const recordingUrl = (
  artist: string,
  track: string,
  mbid?: string,
): string =>
  mbid === undefined || mbid === ""
    ? lbSearchUrl(`${artist} ${track}`, "track")
    : `https://musicbrainz.org/recording/${mbid}`;

const byListenCountDesc = <T extends { readonly listenCount: number }>(
  items: readonly T[],
): readonly T[] => [...items].sort((a, b) => b.listenCount - a.listenCount);

export const toUserTopArtists = (
  items: readonly LbUserTopArtist[],
): readonly UserTopArtist[] =>
  byListenCountDesc(items).map((item) => ({
    name: item.name,
    mbid: item.mbid,
    playcount: item.listenCount,
    url: artistUrl(item.name, item.mbid),
  }));

export const toUserTopTracks = (
  items: readonly LbUserTopRecording[],
): readonly UserTopTrack[] =>
  byListenCountDesc(items).map((item) => ({
    name: item.name,
    artist: item.artist,
    mbid: item.mbid,
    playcount: item.listenCount,
    url: recordingUrl(item.artist, item.name, item.mbid),
  }));

export const toUserRecentTracks = (
  listens: readonly LbListen[],
): readonly UserRecentTrack[] =>
  listens.map((listen) => ({
    name: listen.track,
    artist: listen.artist,
    url: recordingUrl(listen.artist, listen.track, listen.recordingMbid),
  }));

export const toUserLovedTracks = (
  items: readonly LbLovedRecording[],
): readonly UserLovedTrack[] =>
  items.map((item) => ({
    name: item.track,
    artist: item.artist,
    mbid: item.recordingMbid,
    url: recordingUrl(item.artist, item.track, item.recordingMbid),
  }));

type ResolvedRecommendation = {
  readonly mbid: string;
  readonly score: number;
  readonly metadata: LbRecordingMetadata;
};

const resolveRecommendations = (
  recs: readonly LbCfRecommendation[],
  metadataByMbid: ReadonlyMap<string, LbRecordingMetadata>,
): readonly ResolvedRecommendation[] =>
  recs.flatMap((rec) => {
    const metadata = metadataByMbid.get(rec.mbid);
    return metadata === undefined ? [] : [{ ...rec, metadata }];
  });

const dedupeKey = (rec: ResolvedRecommendation): string => {
  const key = recordingKey(rec.metadata.artist, rec.metadata.name);
  return key === "" ? `mbid:${rec.mbid}` : key;
};

const dedupeRecommendations = (
  recs: readonly ResolvedRecommendation[],
): readonly ResolvedRecommendation[] => {
  const keys = recs.map(dedupeKey);
  const firstIndexByKey: ReadonlyMap<string, number> = new Map(
    [...keys.entries()].reverse().map(([index, key]) => [key, index]),
  );
  return recs.filter(
    (_, index) => firstIndexByKey.get(keys[index] ?? "") === index,
  );
};

export const toRecommendedTracks = (
  recs: readonly LbCfRecommendation[],
  metadataByMbid: ReadonlyMap<string, LbRecordingMetadata>,
  limit: number,
): readonly RecommendedTrack[] =>
  dedupeRecommendations(
    byScoreDesc(resolveRecommendations(recs, metadataByMbid)),
  )
    .slice(0, Math.max(0, limit))
    .map((rec) => ({
      name: rec.metadata.name,
      artist: rec.metadata.artist,
      url: recordingUrl(rec.metadata.artist, rec.metadata.name, rec.mbid),
    }));
