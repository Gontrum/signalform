import type { Result } from "@signalform/shared";
import type { HttpSourceConfig, HttpSourceError } from "../http-source.js";

export type ListenBrainzConfig = HttpSourceConfig & {
  readonly labsBaseUrl?: string;
  readonly getToken?: () => string | undefined;
};

export type ListenBrainzError = HttpSourceError;

export type LbSimilarArtist = {
  readonly mbid: string;
  readonly name: string;
  readonly score: number;
};

export type LbSimilarRecording = {
  readonly mbid: string;
  readonly name: string;
  readonly artist: string;
  readonly score: number;
};

export type LbTopRecording = {
  readonly mbid: string;
  readonly name: string;
  readonly artist: string;
  readonly listenCount: number;
  readonly userCount: number;
  readonly lengthMs?: number;
};

export type LbTopReleaseGroup = {
  readonly mbid: string;
  readonly name: string;
  readonly artist: string;
  readonly listenCount: number;
};

export type LbArtistMetadata = {
  readonly name: string;
  readonly wikidataId?: string;
  readonly tags: readonly string[];
};

export type LbRecordingMetadata = {
  readonly name: string;
  readonly artist: string;
  readonly lengthMs?: number;
};

export type LbStatsRange =
  | "this_week"
  | "this_month"
  | "this_year"
  | "week"
  | "month"
  | "quarter"
  | "year"
  | "half_yearly"
  | "all_time";

export type LbUserTopArtist = {
  readonly name: string;
  readonly mbid?: string;
  readonly listenCount: number;
};

export type LbUserTopRecording = {
  readonly name: string;
  readonly artist: string;
  readonly album?: string;
  readonly mbid?: string;
  readonly listenCount: number;
};

export type LbListen = {
  readonly listenedAt: number;
  readonly artist: string;
  readonly track: string;
  readonly album?: string;
  readonly recordingMbid?: string;
};

export type LbLovedRecording = {
  readonly artist: string;
  readonly track: string;
  readonly album?: string;
  readonly recordingMbid?: string;
  readonly recordingMsid?: string;
  readonly lovedAt?: number;
};

export type LbCfRecommendation = {
  readonly mbid: string;
  readonly score: number;
};

type LbSubmissionTrack = {
  readonly artist: string;
  readonly track: string;
  readonly album?: string;
  readonly durationMs?: number;
};

export type LbListenSubmission =
  | (LbSubmissionTrack & {
      readonly listenType: "single";
      readonly listenedAt: number;
    })
  | (LbSubmissionTrack & { readonly listenType: "playing_now" });

export type LbFeedbackScore = 1 | 0;

export type ListenBrainzClient = {
  readonly getSimilarArtists: (
    artistMbid: string,
  ) => Promise<Result<readonly LbSimilarArtist[], ListenBrainzError>>;
  readonly getSimilarRecordings: (
    recordingMbid: string,
  ) => Promise<Result<readonly LbSimilarRecording[], ListenBrainzError>>;
  readonly getTopRecordingsForArtist: (
    artistMbid: string,
  ) => Promise<Result<readonly LbTopRecording[], ListenBrainzError>>;
  readonly getTopReleaseGroupsForArtist: (
    artistMbid: string,
  ) => Promise<Result<readonly LbTopReleaseGroup[], ListenBrainzError>>;
  readonly getTagRadioRecordings: (
    tag: string,
    count: number,
  ) => Promise<Result<readonly string[], ListenBrainzError>>;
  readonly getArtistMetadata: (
    artistMbid: string,
  ) => Promise<Result<LbArtistMetadata, ListenBrainzError>>;
  readonly getRecordingMetadata: (
    mbids: readonly string[],
  ) => Promise<
    Result<ReadonlyMap<string, LbRecordingMetadata>, ListenBrainzError>
  >;
  readonly getUserTopArtists: (
    user: string,
    range: LbStatsRange,
    count: number,
  ) => Promise<Result<readonly LbUserTopArtist[], ListenBrainzError>>;
  readonly getUserTopRecordings: (
    user: string,
    range: LbStatsRange,
    count: number,
  ) => Promise<Result<readonly LbUserTopRecording[], ListenBrainzError>>;
  readonly getUserListens: (
    user: string,
    count: number,
    maxTs?: number,
  ) => Promise<Result<readonly LbListen[], ListenBrainzError>>;
  readonly getUserLovedFeedback: (
    user: string,
    count: number,
  ) => Promise<Result<readonly LbLovedRecording[], ListenBrainzError>>;
  readonly getCfRecommendations: (
    user: string,
    count: number,
  ) => Promise<Result<readonly LbCfRecommendation[], ListenBrainzError>>;
  readonly lookupRecordingMbid: (
    token: string,
    artist: string,
    track: string,
  ) => Promise<Result<string | undefined, ListenBrainzError>>;
  readonly submitListen: (
    token: string,
    listen: LbListenSubmission,
  ) => Promise<Result<void, ListenBrainzError>>;
  readonly submitRecordingFeedback: (
    token: string,
    recordingMbid: string,
    score: LbFeedbackScore,
  ) => Promise<Result<void, ListenBrainzError>>;
};
