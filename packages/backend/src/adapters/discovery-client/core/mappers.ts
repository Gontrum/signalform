import type {
  DeezerAlbum,
  DeezerArtist,
  DeezerTrack,
} from "../../deezer-client/index.js";
import type {
  ArtistTopAlbum,
  ArtistTopTrack,
  SimilarArtist,
  SimilarTrack,
} from "../../lastfm-client/index.js";
import type {
  LbSimilarArtist,
  LbSimilarRecording,
  LbTopRecording,
  LbTopReleaseGroup,
} from "../../listenbrainz-client/index.js";
import {
  positionToMatch,
  rankAlbumsByFans,
  scoresToMatches,
} from "./normalize.js";
import { isSeedTrack } from "./results.js";

export const byScoreDesc = <T extends { readonly score: number }>(
  items: readonly T[],
): readonly T[] => [...items].sort((a, b) => b.score - a.score);

export const durationOrUndefined = (seconds: number): number | undefined =>
  seconds > 0 ? seconds : undefined;

export const toLbSimilarArtists = (
  entries: readonly LbSimilarArtist[],
  limit: number,
): readonly SimilarArtist[] => {
  const sorted = byScoreDesc(entries);
  const matches = scoresToMatches(sorted.map((entry) => entry.score));
  return sorted.slice(0, limit).map((entry, index) => ({
    name: entry.name,
    mbid: entry.mbid,
    match: matches[index] ?? 0,
    url: `https://listenbrainz.org/artist/${entry.mbid}/`,
  }));
};

export const toDeezerRelatedArtists = (
  entries: readonly DeezerArtist[],
  limit: number,
): readonly SimilarArtist[] => {
  const kept = entries.slice(0, limit);
  return kept.map((entry, index) => ({
    name: entry.name,
    match: positionToMatch(index, kept.length),
    url: entry.link,
  }));
};

export const toLbSimilarTracks = (
  entries: readonly LbSimilarRecording[],
  artist: string,
  track: string,
  limit: number,
): readonly SimilarTrack[] => {
  const isSeed = isSeedTrack(artist, track);
  const sorted = byScoreDesc(entries.filter((entry) => !isSeed(entry)));
  const matches = scoresToMatches(sorted.map((entry) => entry.score));
  return sorted.slice(0, limit).map((entry, index) => ({
    name: entry.name,
    artist: entry.artist,
    mbid: entry.mbid,
    match: matches[index] ?? 0,
    url: `https://musicbrainz.org/recording/${entry.mbid}`,
  }));
};

export const toDeezerRadioTracks = (
  entries: readonly DeezerTrack[],
  artist: string,
  track: string,
  limit: number,
): readonly SimilarTrack[] => {
  const isSeed = isSeedTrack(artist, track);
  const kept = entries
    .map((entry) => ({ ...entry, name: entry.title, artist: entry.artistName }))
    .filter((entry) => !isSeed(entry))
    .slice(0, limit);
  return kept.map((entry, index) => ({
    name: entry.name,
    artist: entry.artist,
    match: positionToMatch(index, kept.length),
    duration: durationOrUndefined(entry.durationSec),
    url: entry.link,
  }));
};

export const toDeezerTopTracks = (
  entries: readonly DeezerTrack[],
  limit: number,
): readonly ArtistTopTrack[] =>
  entries.slice(0, limit).map((entry) => ({
    name: entry.title,
    artist: entry.artistName,
    playcount: entry.rank,
    listeners: 0,
    url: entry.link,
  }));

export const toLbTopTracks = (
  entries: readonly LbTopRecording[],
  limit: number,
): readonly ArtistTopTrack[] =>
  entries.slice(0, limit).map((entry) => ({
    name: entry.name,
    artist: entry.artist,
    mbid: entry.mbid,
    playcount: entry.listenCount,
    listeners: entry.userCount,
    url: `https://musicbrainz.org/recording/${entry.mbid}`,
  }));

export const toDeezerTopAlbums = (
  albums: readonly DeezerAlbum[],
  artistName: string,
  limit: number,
): readonly ArtistTopAlbum[] =>
  rankAlbumsByFans(albums)
    .slice(0, limit)
    .map((entry) => ({
      name: entry.title,
      artist: artistName,
      playcount: entry.fans,
      url: entry.link,
    }));

export const toLbTopAlbums = (
  entries: readonly LbTopReleaseGroup[],
  limit: number,
): readonly ArtistTopAlbum[] =>
  entries.slice(0, limit).map((entry) => ({
    name: entry.name,
    artist: entry.artist,
    mbid: entry.mbid,
    playcount: entry.listenCount,
    url: `https://musicbrainz.org/release-group/${entry.mbid}`,
  }));
