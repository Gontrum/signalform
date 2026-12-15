import type { TrackInfo } from '@/domains/playback/core/types'
import type { AlbumDetailResponse, AlbumDetailStatus, AlbumTrack } from './types'

// The insert-and-play endpoint rejects longer lists.
const MAX_INSERTED_TRACKS = 500

export const getAlbumIdParam = (value: unknown): string => (typeof value === 'string' ? value : '')

export const getHistoryString = (value: unknown): string => (typeof value === 'string' ? value : '')

export const getHistoryStringArray = (value: unknown): ReadonlyArray<string> =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

export const parseTidalAudioQuality = (url: string): AlbumTrack['audioQuality'] | undefined => {
  if (url.endsWith('.flc')) {
    return { format: 'FLAC', bitrate: 1411000, sampleRate: 44100, lossless: true }
  }
  if (url.endsWith('.m4a')) {
    return { format: 'AAC', bitrate: 320000, sampleRate: 44100, lossless: false }
  }
  return undefined
}

export const toTidalSearchFallbackAlbum = ({
  title,
  artist,
  coverArtUrl,
  trackUrls,
  trackTitles,
}: {
  readonly title: string
  readonly artist: string
  readonly coverArtUrl: string | null
  readonly trackUrls: ReadonlyArray<string>
  readonly trackTitles: ReadonlyArray<string>
}): AlbumDetailResponse => ({
  id: 'tidal-search',
  title,
  artist,
  releaseYear: null,
  coverArtUrl,
  tracks: trackUrls.map((url, index) => ({
    id: url,
    trackNumber: index + 1,
    title: trackTitles[index] || `Track ${index + 1}`,
    artist: '',
    duration: 0,
    url,
    audioQuality: parseTidalAudioQuality(url),
  })),
})

export const getAlbumErrorStatus = (
  errorType: AlbumDetailStatus | 'NOT_FOUND' | string,
): 'error-not-found' | 'error-server' =>
  errorType === 'NOT_FOUND' ? 'error-not-found' : 'error-server'

const detectSource = (url: string): 'local' | 'qobuz' | 'tidal' | 'unknown' => {
  if (url.startsWith('file://')) {
    return 'local'
  }
  if (url.startsWith('qobuz://')) {
    return 'qobuz'
  }
  if (url.startsWith('tidal://')) {
    return 'tidal'
  }
  return 'unknown'
}

export const getPlaybackFromTrack = (
  { title, artist, coverArtUrl, tracks }: AlbumDetailResponse,
  index: number,
): { readonly track: TrackInfo; readonly followingUrls: ReadonlyArray<string> } | undefined => {
  const tapped = tracks[index]
  if (tapped === undefined || tapped.url === '') {
    return undefined
  }
  return {
    track: {
      id: tapped.id,
      title: tapped.title,
      artist: tapped.artist || artist,
      album: title,
      url: tapped.url,
      duration: tapped.duration,
      source: detectSource(tapped.url),
      audioQuality: tapped.audioQuality,
      coverArtUrl: coverArtUrl ?? undefined,
    },
    followingUrls: tracks
      .slice(index + 1)
      .map(({ url }) => url)
      .filter((url) => url !== '')
      .slice(0, MAX_INSERTED_TRACKS - 1),
  }
}
