import type { Result } from "@signalform/shared";
import type { HttpSourceConfig, HttpSourceError } from "../http-source.js";

export type DeezerConfig = HttpSourceConfig;

export type DeezerError = HttpSourceError;

export type DeezerArtist = {
  readonly id: number;
  readonly name: string;
  readonly link: string;
};

export type DeezerTrack = {
  readonly id: number;
  readonly title: string;
  readonly artistName: string;
  readonly durationSec: number;
  readonly rank: number;
  readonly link: string;
};

export type DeezerAlbum = {
  readonly id: number;
  readonly title: string;
  readonly link: string;
  readonly fans: number;
  readonly recordType: string;
  readonly releaseDate?: string;
};

export type DeezerPlaylist = {
  readonly id: number;
  readonly title: string;
  readonly nbTracks: number;
  readonly link: string;
};

export type DeezerClient = {
  readonly searchArtists: (
    name: string,
    limit: number,
  ) => Promise<Result<readonly DeezerArtist[], DeezerError>>;
  readonly getArtistTopTracks: (
    artistId: number,
    limit: number,
  ) => Promise<Result<readonly DeezerTrack[], DeezerError>>;
  readonly getRelatedArtists: (
    artistId: number,
    limit: number,
  ) => Promise<Result<readonly DeezerArtist[], DeezerError>>;
  readonly getArtistRadio: (
    artistId: number,
    limit: number,
  ) => Promise<Result<readonly DeezerTrack[], DeezerError>>;
  readonly getArtistAlbums: (
    artistId: number,
    limit: number,
  ) => Promise<Result<readonly DeezerAlbum[], DeezerError>>;
  readonly searchPlaylists: (
    query: string,
    limit: number,
  ) => Promise<Result<readonly DeezerPlaylist[], DeezerError>>;
  readonly getPlaylistTracks: (
    playlistId: number,
    limit: number,
    index?: number,
  ) => Promise<Result<readonly DeezerTrack[], DeezerError>>;
};
