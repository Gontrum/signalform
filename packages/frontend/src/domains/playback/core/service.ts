import type { PlayerStatusPayload, QueuePreviewItem, QueueTrack } from '@signalform/shared'
import type { MessageKey } from '@/i18n'
import { getSourceLabel, type SourceTranslator } from '@/utils/sourceInfo'
import type { PlaybackSnapshot, PlaybackStatus, TrackInfo, TrackPlaybackState } from './types'

type PlaybackState = {
  readonly isPlaying: boolean
  readonly isPaused: boolean
}

export const getPlaybackState = (status: PlaybackStatus): PlaybackState => {
  if (status === 'playing') {
    return { isPlaying: true, isPaused: false }
  }

  if (status === 'paused') {
    return { isPlaying: false, isPaused: true }
  }

  return { isPlaying: false, isPaused: false }
}

export const getTrackPlaybackState = (
  trackUrl: string,
  playback: PlaybackSnapshot,
): TrackPlaybackState | undefined => {
  if (trackUrl === '' || playback.currentTrackUrl !== trackUrl) {
    return undefined
  }

  if (playback.isPlaying) {
    return 'playing'
  }

  return playback.isPaused ? 'paused' : undefined
}

export const normalizeCurrentTime = (status: PlaybackStatus, currentTime: number): number =>
  status === 'stopped' ? 0 : currentTime

export const mapStatusTrackToTrackInfo = (
  track: NonNullable<PlayerStatusPayload['currentTrack']>,
): TrackInfo => ({
  id: track.id,
  title: track.title,
  artist: track.artist,
  album: track.album,
  url: track.sources[0]?.url ?? '',
  duration: track.duration,
  source: track.sources[0]?.source,
  audioQuality: track.sources[0]?.quality,
  coverArtUrl: track.coverArtUrl,
  artistId: track.artistId,
  albumId: track.albumId,
})

export const mapQueueTracksToQueuePreview = (
  tracks: readonly QueueTrack[],
): readonly QueuePreviewItem[] =>
  tracks.slice(tracks.findIndex((track) => track.isCurrent) + 1).map((track) => ({
    id: track.id,
    title: track.title,
    artist: track.artist,
  }))

export const calculateProgressPercent = (
  currentTime: number,
  trackDuration: number | null,
): number => {
  if (!trackDuration || trackDuration === 0) {
    return 0
  }

  return (currentTime / trackDuration) * 100
}

export const createTrackAnnouncement = (t: SourceTranslator, track: TrackInfo | null): string => {
  if (track === null) {
    return ''
  }

  return t('nowPlaying.trackAnnouncement')
    .replace('{title}', track.title)
    .replace('{name}', track.artist)
}

export const createAlsoAvailableText = (t: SourceTranslator, track: TrackInfo | null): string => {
  if (!track?.availableSources || track.availableSources.length <= 1) {
    return ''
  }

  const otherSources = track.availableSources
    .filter((source) => source.source !== track.source)
    .map((source) => getSourceLabel(t, source.source))

  return otherSources.length > 0
    ? t('source.alsoAvailable').replace('{sources}', otherSources.join(', '))
    : ''
}

export const validateVolumeLevel = (level: number): MessageKey | null => {
  if (level < 0 || level > 100) {
    return 'nowPlaying.error.volumeRange'
  }

  return null
}

export const validateSeekPosition = (
  seconds: number,
  trackDuration: number | null,
): MessageKey | null => {
  if (!trackDuration || trackDuration <= 0) {
    return 'nowPlaying.error.seekDurationUnknown'
  }

  if (seconds < 0 || seconds > trackDuration) {
    return 'nowPlaying.error.seekOutOfRange'
  }

  return null
}

export const calculateSeekTimeFromOffset = (
  offset: number,
  width: number,
  trackDuration: number | null,
): number => {
  const duration = trackDuration ?? 0
  const percent = Math.max(0, Math.min(1, offset / width))
  return Math.floor(percent * duration)
}
