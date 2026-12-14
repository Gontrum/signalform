import type { Result } from "@signalform/shared";
import type { HttpSourceConfig, HttpSourceError } from "../http-source.js";

export type MusicBrainzConfig = HttpSourceConfig;

export type MusicBrainzError = HttpSourceError;

export type MusicBrainzArtist = {
  readonly mbid: string;
  readonly name: string;
  readonly score: number;
};

export type MusicBrainzRecording = {
  readonly mbid: string;
  readonly title: string;
  readonly artist: string;
  readonly score: number;
  readonly lengthMs?: number;
};

export type MusicBrainzReleaseGroup = {
  readonly mbid: string;
  readonly title: string;
  readonly artist: string;
  readonly score: number;
};

export type MusicBrainzGenre = {
  readonly name: string;
  readonly count: number;
};

export type MusicBrainzEntityDetails = {
  readonly mbid: string;
  readonly name: string;
  readonly wikidataId?: string;
  readonly discogsId?: number;
  readonly genres: readonly MusicBrainzGenre[];
};

export type MusicBrainzClient = {
  readonly getGenreNames: () => Promise<
    Result<readonly string[], MusicBrainzError>
  >;
  readonly searchArtist: (
    name: string,
    limit?: number,
  ) => Promise<Result<readonly MusicBrainzArtist[], MusicBrainzError>>;
  readonly searchRecording: (
    artist: string,
    track: string,
    limit?: number,
  ) => Promise<Result<readonly MusicBrainzRecording[], MusicBrainzError>>;
  readonly searchReleaseGroup: (
    artist: string,
    album: string,
    limit?: number,
  ) => Promise<Result<readonly MusicBrainzReleaseGroup[], MusicBrainzError>>;
  readonly getArtistDetails: (
    mbid: string,
  ) => Promise<Result<MusicBrainzEntityDetails, MusicBrainzError>>;
  readonly getReleaseGroupDetails: (
    mbid: string,
  ) => Promise<Result<MusicBrainzEntityDetails, MusicBrainzError>>;
};
