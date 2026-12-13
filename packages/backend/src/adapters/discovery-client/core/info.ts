import type { Language } from "../../../infrastructure/config/index.js";
import type { AlbumInfo, ArtistInfo } from "../../lastfm-client/index.js";
import type { MusicBrainzReleaseGroup } from "../../musicbrainz-client/index.js";
import { normalizeName } from "./normalize.js";

export type Sitelink = {
  readonly language: string;
  readonly title: string;
};

export type GenreCount = {
  readonly name: string;
  readonly count: number;
};

export type InfoInput = {
  readonly name: string;
  readonly mbid?: string;
  readonly genres: readonly GenreCount[];
  readonly extract?: string;
};

const DEFAULT_GENRE_LIMIT = 5;

const sitelinkFor = (
  sitelinks: Readonly<Record<string, string>>,
  language: string,
): Sitelink | undefined => {
  const title = sitelinks[language]?.trim();
  return title ? { language, title } : undefined;
};

export const pickSitelink = (
  sitelinks: Readonly<Record<string, string>>,
  language: Language,
): Sitelink | undefined =>
  sitelinkFor(sitelinks, language) ?? sitelinkFor(sitelinks, "en");

const byCountDescThenName = (a: GenreCount, b: GenreCount): number =>
  b.count - a.count || a.name.localeCompare(b.name);

const trimmedNonBlank = (
  genres: readonly GenreCount[],
): readonly GenreCount[] =>
  genres
    .map((genre) => ({ name: genre.name.trim(), count: genre.count }))
    .filter((genre) => genre.name !== "");

const dedupeCaseInsensitive = (
  sorted: readonly GenreCount[],
): readonly GenreCount[] =>
  sorted.filter(
    (genre, index) =>
      sorted.findIndex(
        (other) => other.name.toLowerCase() === genre.name.toLowerCase(),
      ) === index,
  );

export const topGenres = (
  genres: readonly GenreCount[],
  limit: number = DEFAULT_GENRE_LIMIT,
): readonly string[] =>
  dedupeCaseInsensitive([...trimmedNonBlank(genres)].sort(byCountDescThenName))
    .slice(0, limit)
    .map((genre) => genre.name);

const mbidField = (mbid: string | undefined): { readonly mbid?: string } =>
  mbid ? { mbid } : {};

export const toArtistInfo = (input: InfoInput): ArtistInfo => ({
  name: input.name,
  ...mbidField(input.mbid),
  listeners: 0,
  playcount: 0,
  tags: topGenres(input.genres),
  bio: input.extract ?? "",
});

export const toAlbumInfo = (input: InfoInput): AlbumInfo => ({
  name: input.name,
  ...mbidField(input.mbid),
  listeners: 0,
  playcount: 0,
  tags: topGenres(input.genres),
  wiki: input.extract ?? "",
});

const MIN_CONFIDENT_RELEASE_GROUP_SCORE = 90;

const highestScore = (
  groups: readonly MusicBrainzReleaseGroup[],
): MusicBrainzReleaseGroup | undefined =>
  groups.reduce<MusicBrainzReleaseGroup | undefined>(
    (best, group) =>
      best === undefined || group.score > best.score ? group : best,
    undefined,
  );

export const pickReleaseGroup = (
  artist: string,
  album: string,
  groups: readonly MusicBrainzReleaseGroup[],
): MusicBrainzReleaseGroup | undefined => {
  const targetArtist = normalizeName(artist);
  const targetTitle = normalizeName(album);
  if (targetArtist === "" || targetTitle === "") {
    return undefined;
  }
  const candidates = groups.filter(
    (group) => normalizeName(group.artist) === targetArtist,
  );
  return (
    highestScore(
      candidates.filter((group) => normalizeName(group.title) === targetTitle),
    ) ??
    highestScore(
      candidates.filter(
        (group) => group.score >= MIN_CONFIDENT_RELEASE_GROUP_SCORE,
      ),
    )
  );
};
