import type { Result } from "@signalform/shared";
import type { HttpSourceConfig, HttpSourceError } from "../http-source.js";

export type ListenBrainzConfig = HttpSourceConfig & {
  readonly labsBaseUrl?: string;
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

export type LbRecordingMetadata = {
  readonly name: string;
  readonly artist: string;
  readonly lengthMs?: number;
};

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
  readonly getRecordingMetadata: (
    mbids: readonly string[],
  ) => Promise<
    Result<ReadonlyMap<string, LbRecordingMetadata>, ListenBrainzError>
  >;
};
