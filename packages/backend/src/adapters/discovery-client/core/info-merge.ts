import { err, ok, type Result } from "@signalform/shared";
import type {
  DiscogsArtistProfile,
  DiscogsMaster,
} from "../../discogs-client/index.js";
import type { LbArtistMetadata } from "../../listenbrainz-client/index.js";
import type {
  MusicBrainzEntityDetails,
  MusicBrainzReleaseGroup,
} from "../../musicbrainz-client/index.js";
import type { AlbumInfo, ArtistInfo, DiscoveryError } from "../types.js";
import { cleanDiscogsMarkup } from "./discogs-markup.js";
import { toAlbumInfo, toArtistInfo, type GenreCount } from "./info.js";
import { combineMisses, isTransient, NONE, type Miss } from "./results.js";

export type ArtistIdentity = {
  readonly name: string;
  readonly mbid: string;
  readonly wikidataId?: string;
  readonly discogsId?: number;
  readonly genres: readonly GenreCount[];
};

export type ArtistInfoSources = {
  readonly artist: string;
  readonly mbid: Result<string, Miss>;
  readonly lbMetadata?: LbArtistMetadata;
  readonly mbDetails?: Result<MusicBrainzEntityDetails, Miss>;
};

export type DiscogsAlbumInfo = {
  readonly notes?: string;
  readonly tags: readonly string[];
  readonly error?: Miss;
};

export type AlbumInfoSources = {
  readonly album: string;
  readonly releaseGroup: Result<MusicBrainzReleaseGroup, Miss>;
  readonly mbDetails?: Result<MusicBrainzEntityDetails, Miss>;
  readonly extract?: string;
  readonly discogs: DiscogsAlbumInfo;
};

const valueOf = <T>(result: Result<T, Miss> | undefined): T | undefined =>
  result?.ok ? result.value : undefined;

const missOf = (result: Result<unknown, Miss> | undefined): Miss =>
  result === undefined || result.ok ? NONE : result.error;

const withoutCount = (names: readonly string[]): readonly GenreCount[] =>
  names.map((name) => ({ name, count: 0 }));

export const needsMbDetails = (
  lbMetadata: LbArtistMetadata | undefined,
): boolean =>
  lbMetadata === undefined ||
  lbMetadata.wikidataId === undefined ||
  lbMetadata.tags.length === 0;

export const needsDiscogsText = (wikiText: string | undefined): boolean =>
  wikiText === undefined;

export const needsDiscogsAlbumInfo = (
  wikiText: string | undefined,
  mbDetails: MusicBrainzEntityDetails | undefined,
): boolean =>
  needsDiscogsText(wikiText) || (mbDetails?.genres.length ?? 0) === 0;

export const albumLookupName = (
  album: string,
  mbDetails: MusicBrainzEntityDetails | undefined,
): string => mbDetails?.name ?? album;

const isDiscogsTransient = (miss: Miss): boolean =>
  miss.kind === "error" &&
  (isTransient(miss.error) ||
    (miss.error.type === "ApiError" && miss.error.code === 429));

export const discogsMiss = (miss: Miss): Miss =>
  miss.kind === "open" || isDiscogsTransient(miss) ? miss : NONE;

const combineWithDiscogs = (
  primary: Miss,
  discogs: Miss | undefined,
): DiscoveryError => {
  const fallback = discogsMiss(discogs ?? NONE);
  return combineMisses(primary, fallback.kind === "none" ? primary : fallback);
};

export const discogsArtistBio = (
  profile: DiscogsArtistProfile,
): string | undefined => {
  const bio =
    profile.profile === undefined ? "" : cleanDiscogsMarkup(profile.profile);
  return bio === "" ? undefined : bio;
};

export const toDiscogsAlbumInfo = (
  master: Result<DiscogsMaster, Miss>,
): DiscogsAlbumInfo => {
  if (!master.ok) {
    return { tags: [], error: master.error };
  }
  const notes =
    master.value.notes === undefined
      ? undefined
      : cleanDiscogsMarkup(master.value.notes);
  return {
    ...(notes ? { notes } : {}),
    tags: [...master.value.genres, ...master.value.styles],
  };
};

export const mergeArtistInfoSources = (
  sources: ArtistInfoSources,
): Result<ArtistIdentity, Miss> => {
  if (!sources.mbid.ok) {
    return err(sources.mbid.error);
  }
  const metadata = sources.lbMetadata;
  const details = valueOf(sources.mbDetails);
  if (metadata === undefined && details === undefined) {
    return err(missOf(sources.mbDetails));
  }
  const wikidataId = metadata?.wikidataId ?? details?.wikidataId;
  const discogsId = details?.discogsId;
  return ok({
    name: metadata?.name ?? details?.name ?? sources.artist,
    mbid: sources.mbid.value,
    ...(wikidataId !== undefined ? { wikidataId } : {}),
    ...(discogsId !== undefined ? { discogsId } : {}),
    genres:
      metadata !== undefined && metadata.tags.length > 0
        ? withoutCount(metadata.tags)
        : (details?.genres ?? []),
  });
};

export const artistInfoFromIdentity = (
  identity: ArtistIdentity,
  wikiText: string | undefined,
  discogsBio: string | undefined,
): ArtistInfo =>
  toArtistInfo({
    name: identity.name,
    mbid: identity.mbid,
    genres: identity.genres,
    extract: wikiText ?? discogsBio,
  });

export const artistInfoFromDiscogs = (
  primaryMiss: Miss,
  profile: Result<DiscogsArtistProfile, Miss>,
): Result<ArtistInfo, DiscoveryError> => {
  if (!profile.ok) {
    return err(combineWithDiscogs(primaryMiss, profile.error));
  }
  const bio = discogsArtistBio(profile.value);
  return bio === undefined
    ? err(combineWithDiscogs(primaryMiss, NONE))
    : ok(toArtistInfo({ name: profile.value.name, genres: [], extract: bio }));
};

export const mergeAlbumInfoSources = (
  sources: AlbumInfoSources,
): Result<AlbumInfo, DiscoveryError> => {
  const details = valueOf(sources.mbDetails);
  const { discogs } = sources;
  if (
    details === undefined &&
    discogs.notes === undefined &&
    discogs.tags.length === 0
  ) {
    const mbMiss = sources.releaseGroup.ok
      ? missOf(sources.mbDetails)
      : sources.releaseGroup.error;
    return err(combineWithDiscogs(mbMiss, discogs.error));
  }
  return ok(
    toAlbumInfo({
      name: albumLookupName(sources.album, details),
      ...(details !== undefined ? { mbid: details.mbid } : {}),
      genres:
        details !== undefined && details.genres.length > 0
          ? details.genres
          : withoutCount(discogs.tags),
      extract: sources.extract ?? discogs.notes,
    }),
  );
};
