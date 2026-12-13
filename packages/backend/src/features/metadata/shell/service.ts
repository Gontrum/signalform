import { ok, err, type AudioQuality, type Result } from "@signalform/shared";
import type {
  AlbumTrackRaw,
  LmsClient,
  LmsConfig,
  SearchResult,
} from "../../../adapters/lms-client/index.js";
import { parseAudioQuality } from "../../../adapters/lms-client/helpers.js";
import type {
  ArtistTopAlbum as DiscoveryArtistTopAlbum,
  ArtistTopTrack as DiscoveryArtistTopTrack,
  DiscoveryError,
} from "../../../adapters/discovery-client/index.js";
import {
  buildAlbumDetail,
  mapArtistAlbumPopularity,
  resolveArtistTopTracks,
} from "../core/service.js";
import type {
  AlbumDetail,
  AlbumServiceError,
  ArtistPopularityServiceError,
  ArtistTopAlbumsResponse,
  ArtistTopTracksResponse,
} from "../core/types.js";

export type ArtistPopularityClient = {
  readonly getArtistTopTracks: (
    artist: string,
    limit?: number,
  ) => Promise<Result<readonly DiscoveryArtistTopTrack[], DiscoveryError>>;
  readonly getArtistTopAlbums: (
    artist: string,
    limit?: number,
  ) => Promise<Result<readonly DiscoveryArtistTopAlbum[], DiscoveryError>>;
};

const mapDiscoveryPopularityError = (
  error: DiscoveryError,
): ArtistPopularityServiceError =>
  error.type === "NotFoundError"
    ? { type: "NotFound", message: error.message }
    : { type: "Unavailable", message: error.message };

const withAudioQuality = (
  raw: AlbumTrackRaw,
): AlbumTrackRaw & { readonly audioQuality?: AudioQuality } => ({
  ...raw,
  audioQuality: parseAudioQuality(raw),
});

export const getAlbumDetail = async (
  albumId: string,
  lmsClient: LmsClient,
  config: LmsConfig,
): Promise<Result<AlbumDetail, AlbumServiceError>> => {
  const tracksResult = await lmsClient.getAlbumTracks(albumId);

  if (!tracksResult.ok) {
    return err({ type: "LmsError", message: tracksResult.error.message });
  }

  const tracks = tracksResult.value;

  if (tracks.length === 0) {
    return err({
      type: "NotFound",
      message: `Album ${albumId} not found or has no tracks`,
    });
  }

  const baseUrl = `http://${config.host}:${config.port}`;

  return ok(buildAlbumDetail(albumId, tracks.map(withAudioQuality), baseUrl));
};

const searchLocalCandidates = async (
  artist: string,
  topTrack: DiscoveryArtistTopTrack,
  lmsClient: LmsClient,
): Promise<readonly SearchResult[]> => {
  const result = await lmsClient.search(`${artist} ${topTrack.name}`, {
    tidalEnabled: false,
  });
  return result.ok ? result.value.tracks : [];
};

const searchTidalCandidates = async (
  artist: string,
  lmsClient: LmsClient,
): Promise<readonly SearchResult[]> => {
  const result = await lmsClient.search(artist);
  if (!result.ok) {
    return [];
  }
  return result.value.tracks.filter((t) => t.source === "tidal");
};

export const getArtistTopTracksByName = async (
  artist: string,
  lmsClient: LmsClient,
  popularityClient: ArtistPopularityClient,
  limit: number,
): Promise<Result<ArtistTopTracksResponse, ArtistPopularityServiceError>> => {
  const topTracksResult = await popularityClient.getArtistTopTracks(
    artist,
    limit,
  );
  if (!topTracksResult.ok) {
    return err(mapDiscoveryPopularityError(topTracksResult.error));
  }

  const [localCandidateSets, tidalCandidates] = await Promise.all([
    Promise.all(
      topTracksResult.value.map((topTrack) =>
        searchLocalCandidates(artist, topTrack, lmsClient),
      ),
    ),
    searchTidalCandidates(artist, lmsClient),
  ]);

  const candidateSets = localCandidateSets.map(
    (localCandidates): readonly SearchResult[] => [
      ...localCandidates,
      ...tidalCandidates,
    ],
  );

  return ok({
    artist,
    tracks: resolveArtistTopTracks(
      artist,
      topTracksResult.value,
      candidateSets,
    ),
  });
};

export const getArtistTopAlbumsByName = async (
  artist: string,
  popularityClient: ArtistPopularityClient,
  limit: number,
): Promise<Result<ArtistTopAlbumsResponse, ArtistPopularityServiceError>> => {
  const topAlbumsResult = await popularityClient.getArtistTopAlbums(
    artist,
    limit,
  );
  if (!topAlbumsResult.ok) {
    return err(mapDiscoveryPopularityError(topAlbumsResult.error));
  }

  return ok({
    artist,
    albums: mapArtistAlbumPopularity(topAlbumsResult.value),
  });
};
