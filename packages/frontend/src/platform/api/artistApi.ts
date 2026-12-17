import { z } from 'zod'
import type { Result } from '@signalform/shared'
import { getApiUrl } from '@/utils/runtimeUrls'
import { fetchJsonResult } from '@/platform/api/requestResult'
import { parseErrorBody, mapApiThrownError } from '@/platform/api/apiHelpers'
import { albumLikeFields } from '@/platform/api/commonSchemas'
import { proxyCoverArtUrl } from '@/platform/api/coverArtProxy'
import type {
  ArtistAlbum,
  ArtistApiError,
  ArtistTopAlbumsResponse,
  ArtistTopTracksResponse,
  ArtistByNameAlbum,
  ArtistByNameResponse,
  ArtistTidalReleases,
} from '@/domains/artist/core/types'

const ArtistByNameAlbumSchema = z.object({
  ...albumLikeFields,
  source: z.string().optional(),
})

const ArtistByNameResponseSchema = z.object({
  localAlbums: z.array(ArtistByNameAlbumSchema),
  tidalAlbums: z.array(ArtistByNameAlbumSchema),
})

const ArtistTidalReleasesSchema = z.object({
  singles: z.array(ArtistByNameAlbumSchema),
  compilations: z.array(ArtistByNameAlbumSchema),
})

const ArtistTopTrackSchema = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  url: z.string(),
  source: z.enum(['local', 'qobuz', 'tidal', 'unknown']),
  playcount: z.number(),
  listeners: z.number(),
  rank: z.number(),
  coverArtUrl: z.string().optional(),
})

const ArtistTopTracksResponseSchema = z.object({
  artist: z.string(),
  tracks: z.array(ArtistTopTrackSchema),
})

const ArtistAlbumPopularitySchema = z.object({
  title: z.string(),
  artist: z.string(),
  playcount: z.number(),
  rank: z.number(),
})

const ArtistTopAlbumsResponseSchema = z.object({
  artist: z.string(),
  albums: z.array(ArtistAlbumPopularitySchema),
})

const mapArtistParseError = (message: string): ArtistApiError => ({
  type: 'PARSE_ERROR',
  message,
})

const mapArtistThrownError = (error: unknown): ArtistApiError => mapApiThrownError(error)

const withProxiedCover = (album: ArtistByNameAlbum): ArtistByNameAlbum => ({
  ...album,
  coverArtUrl: proxyCoverArtUrl(album.coverArtUrl),
})

export const getArtistByName = async (
  name: string,
): Promise<Result<ArtistByNameResponse, ArtistApiError>> => {
  return await fetchJsonResult(
    getApiUrl(`/api/artist/by-name?name=${encodeURIComponent(name)}`),
    {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    },
    {
      schema: ArtistByNameResponseSchema,
      mapValue: (value: ArtistByNameResponse): ArtistByNameResponse => ({
        ...value,
        localAlbums: value.localAlbums.map(withProxiedCover),
        tidalAlbums: value.tidalAlbums.map(withProxiedCover),
      }),
      mapHttpError: async (response) => {
        const message =
          (await parseErrorBody(response)) ?? `Artist by-name fetch failed: HTTP ${response.status}`
        return { type: 'SERVER_ERROR', status: response.status, message }
      },
      mapThrownError: mapArtistThrownError,
      mapParseError: mapArtistParseError,
    },
  )
}

export const getArtistTidalReleases = async (
  name: string,
): Promise<Result<ArtistTidalReleases, ArtistApiError>> => {
  return await fetchJsonResult(
    getApiUrl(`/api/artist/tidal-releases?name=${encodeURIComponent(name)}`),
    {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
    },
    {
      schema: ArtistTidalReleasesSchema,
      mapValue: (value: ArtistTidalReleases): ArtistTidalReleases => ({
        singles: value.singles.map(withProxiedCover),
        compilations: value.compilations.map(withProxiedCover),
      }),
      mapHttpError: async (response) => {
        const message =
          (await parseErrorBody(response)) ??
          `Artist Tidal releases fetch failed: HTTP ${response.status}`
        return { type: 'SERVER_ERROR', status: response.status, message }
      },
      mapThrownError: mapArtistThrownError,
      mapParseError: mapArtistParseError,
    },
  )
}

export const getArtistTopTracks = async (
  name: string,
  limit?: number,
): Promise<Result<ArtistTopTracksResponse, ArtistApiError>> => {
  const limitParam = limit !== undefined ? `&limit=${limit}` : ''
  return await fetchJsonResult(
    getApiUrl(`/api/artist/top-tracks?name=${encodeURIComponent(name)}${limitParam}`),
    {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
    },
    {
      schema: ArtistTopTracksResponseSchema,
      mapValue: (value: ArtistTopTracksResponse): ArtistTopTracksResponse => ({
        ...value,
        tracks: value.tracks.map((track) => ({
          ...track,
          coverArtUrl: proxyCoverArtUrl(track.coverArtUrl),
        })),
      }),
      mapHttpError: async (response) => {
        const message =
          (await parseErrorBody(response)) ??
          `Artist top tracks fetch failed: HTTP ${response.status}`

        return response.status === 404
          ? { type: 'NOT_FOUND', message }
          : { type: 'SERVER_ERROR', status: response.status, message }
      },
      mapThrownError: mapArtistThrownError,
      mapParseError: mapArtistParseError,
    },
  )
}

export const getArtistTopAlbums = async (
  name: string,
): Promise<Result<ArtistTopAlbumsResponse, ArtistApiError>> => {
  return await fetchJsonResult(
    getApiUrl(`/api/artist/top-albums?name=${encodeURIComponent(name)}`),
    {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    },
    {
      schema: ArtistTopAlbumsResponseSchema,
      mapHttpError: async (response) => {
        const message =
          (await parseErrorBody(response)) ??
          `Artist top albums fetch failed: HTTP ${response.status}`

        return response.status === 404
          ? { type: 'NOT_FOUND', message }
          : { type: 'SERVER_ERROR', status: response.status, message }
      },
      mapThrownError: mapArtistThrownError,
      mapParseError: mapArtistParseError,
    },
  )
}

export const startArtistRadio = async (
  artistName: string,
): Promise<
  Result<{ readonly artistName: string; readonly tracksAdded: number }, ArtistApiError>
> => {
  return await fetchJsonResult(
    getApiUrl('/api/artist-radio/start'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artistName }),
      signal: AbortSignal.timeout(30000),
    },
    {
      schema: z.object({ artistName: z.string(), tracksAdded: z.number() }),
      mapHttpError: async (response) => {
        const message =
          (await parseErrorBody(response)) ?? `Artist radio failed: HTTP ${response.status}`
        return response.status === 404
          ? { type: 'NOT_FOUND', message }
          : { type: 'SERVER_ERROR', status: response.status, message }
      },
      mapThrownError: mapArtistThrownError,
      mapParseError: mapArtistParseError,
    },
  )
}

export type {
  ArtistAlbum,
  ArtistApiError,
  ArtistTopAlbumsResponse,
  ArtistTopTracksResponse,
  ArtistByNameAlbum,
  ArtistByNameResponse,
  ArtistTidalReleases,
}
