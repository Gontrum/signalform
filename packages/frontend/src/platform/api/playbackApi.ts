import { z } from 'zod'
import type { RepeatMode, Result, ShuffleMode } from '@signalform/shared'
import { getApiUrl } from '@/utils/runtimeUrls'
import { fetchJsonResult, fetchVoidResult } from '@/platform/api/requestResult'
import {
  mapValidatableThrownError,
  mapValidatableHttpError,
  type ValidatableApiError,
  type ValidatableRequestConfig,
} from '@/platform/api/apiHelpers'
import { AudioQualitySchema } from '@/platform/api/commonSchemas'

const VolumeResponseSchema = z.object({ level: z.number() })

const TimeResponseSchema = z.object({ seconds: z.number() })

const QueuePreviewItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string(),
})

const CurrentTrackStatusSchema = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  url: z.string(),
  duration: z.number().optional(),
  source: z.enum(['local', 'qobuz', 'tidal', 'unknown']),
  coverArtUrl: z.string().optional(),
  artistId: z.string().optional(),
  albumId: z.string().optional(),
  audioQuality: AudioQualitySchema.optional(),
})

const ShuffleModeSchema: z.ZodType<ShuffleMode> = z.enum(['off', 'songs', 'albums'])

const RepeatModeSchema: z.ZodType<RepeatMode> = z.enum(['off', 'track', 'playlist'])

// Optional, not defaulted: a backend older than the mode routes omits both
// fields entirely, and a status without them must still parse.
const PlaybackStatusResponseSchema = z.object({
  status: z.enum(['playing', 'paused', 'stopped']),
  currentTime: z.number(),
  currentTrack: CurrentTrackStatusSchema.optional(),
  queuePreview: z.array(QueuePreviewItemSchema),
  shuffle: ShuffleModeSchema.optional(),
  repeat: RepeatModeSchema.optional(),
})

export type PlaybackStatusResponse = z.infer<typeof PlaybackStatusResponseSchema>

export type PlaybackApiError = ValidatableApiError

type JsonRequestConfig<TParsed> = ValidatableRequestConfig & {
  readonly schema: z.ZodType<TParsed>
}

// Thin same-signature wrappers with an explicit `PlaybackApiError` return
// type, widening the shared helpers' narrower unions (see apiHelpers.ts).
const mapPlaybackThrownError = (
  abortMessage: string,
  timeoutMessage: string,
): ((error: unknown) => PlaybackApiError) => mapValidatableThrownError(abortMessage, timeoutMessage)

const mapPlaybackHttpError = (
  fallbackMessage: string,
  validationStatuses?: ReadonlyArray<number>,
): ((response: Response) => Promise<PlaybackApiError>) =>
  mapValidatableHttpError(fallbackMessage, validationStatuses)

const buildJsonRequestOptions = <TParsed>(
  config: JsonRequestConfig<TParsed>,
): {
  readonly schema: z.ZodType<TParsed>
  readonly mapHttpError: (response: Response) => Promise<PlaybackApiError>
  readonly mapThrownError: (error: unknown) => PlaybackApiError
  readonly mapParseError: (message: string) => PlaybackApiError
} => ({
  schema: config.schema,
  mapHttpError: mapPlaybackHttpError(config.fallbackMessage, config.validationStatuses),
  mapThrownError: mapPlaybackThrownError(config.abortMessage, config.timeoutMessage),
  mapParseError: (message) => ({ type: 'PARSE_ERROR', message }),
})

const runVoidPlaybackRequest = async (
  config: ValidatableRequestConfig,
): Promise<Result<void, PlaybackApiError>> => {
  return await fetchVoidResult(config.url, config.init, {
    mapHttpError: mapPlaybackHttpError(config.fallbackMessage, config.validationStatuses),
    mapThrownError: mapPlaybackThrownError(config.abortMessage, config.timeoutMessage),
  })
}

const runJsonPlaybackRequest = async <TParsed>(
  config: JsonRequestConfig<TParsed>,
): Promise<Result<TParsed, PlaybackApiError>> => {
  return await fetchJsonResult(config.url, config.init, buildJsonRequestOptions(config))
}

const runMappedJsonPlaybackRequest = async <TParsed, TResult>(
  config: JsonRequestConfig<TParsed> & { readonly mapValue: (value: TParsed) => TResult },
): Promise<Result<TResult, PlaybackApiError>> => {
  return await fetchJsonResult(config.url, config.init, {
    ...buildJsonRequestOptions(config),
    mapValue: config.mapValue,
  })
}

export const insertAndPlay = async (
  trackUrls: readonly string[],
): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/queue/insert-and-play'),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trackUrls }),
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Playback failed',
    abortMessage: 'Playback request was aborted',
    timeoutMessage: 'Playback request timed out (15s)',
    validationStatuses: [400],
  })
}

export const nextTrack = async (): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/next'),
    init: {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Skip to next failed',
    abortMessage: 'Skip request was aborted',
    timeoutMessage: 'Skip request timed out (15s)',
  })
}

export const previousTrack = async (): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/previous'),
    init: {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Skip to previous failed',
    abortMessage: 'Skip request was aborted',
    timeoutMessage: 'Skip request timed out (15s)',
  })
}

export const pausePlayback = async (): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/pause'),
    init: {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Pause failed',
    abortMessage: 'Pause request was aborted',
    timeoutMessage: 'Pause request timed out (15s)',
  })
}

export const resumePlayback = async (): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/resume'),
    init: {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Resume failed',
    abortMessage: 'Resume request was aborted',
    timeoutMessage: 'Resume request timed out (15s)',
  })
}

export const setVolume = async (level: number): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/volume'),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ level }),
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Set volume failed',
    abortMessage: 'Set volume request was aborted',
    timeoutMessage: 'Set volume request timed out (15s)',
    validationStatuses: [400],
  })
}

export const getVolume = async (): Promise<Result<number, PlaybackApiError>> => {
  return await runMappedJsonPlaybackRequest({
    url: getApiUrl('/api/playback/volume'),
    init: {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    },
    schema: VolumeResponseSchema,
    mapValue: (value) => value.level,
    fallbackMessage: 'Get volume failed',
    abortMessage: 'Get volume request was aborted',
    timeoutMessage: 'Get volume request timed out (5s)',
  })
}

export const setShuffleMode = async (
  mode: ShuffleMode,
): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/shuffle'),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode }),
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Set shuffle mode failed',
    abortMessage: 'Set shuffle mode request was aborted',
    timeoutMessage: 'Set shuffle mode request timed out (15s)',
    validationStatuses: [400],
  })
}

export const setRepeatMode = async (mode: RepeatMode): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/repeat'),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode }),
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Set repeat mode failed',
    abortMessage: 'Set repeat mode request was aborted',
    timeoutMessage: 'Set repeat mode request timed out (15s)',
    validationStatuses: [400],
  })
}

export const seek = async (seconds: number): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/seek'),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ seconds }),
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Seek failed',
    abortMessage: 'Seek request was aborted',
    timeoutMessage: 'Seek request timed out (15s)',
    validationStatuses: [400],
  })
}

export const playAlbum = async (albumId: string): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/play-album'),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ albumId }),
      signal: AbortSignal.timeout(5000),
    },
    fallbackMessage: 'Album playback failed',
    abortMessage: 'Album playback request was aborted',
    timeoutMessage: 'Album playback request timed out (5s)',
    validationStatuses: [400],
  })
}

export const playTidalSearchAlbum = async (
  albumTitle: string,
  artist: string,
  trackUrls: ReadonlyArray<string>,
): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/play-tidal-search-album'),
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ albumTitle, artist, trackUrls }),
      signal: AbortSignal.timeout(15000),
    },
    fallbackMessage: 'Play Tidal album failed',
    abortMessage: 'Play Tidal album request was aborted',
    timeoutMessage: 'Play Tidal album request timed out',
    validationStatuses: [400],
  })
}

export const playTrackList = async (
  urls: ReadonlyArray<string>,
): Promise<Result<void, PlaybackApiError>> => {
  return await runVoidPlaybackRequest({
    url: getApiUrl('/api/playback/play-track-list'),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ urls }),
      signal: AbortSignal.timeout(10000),
    },
    fallbackMessage: 'Play track list failed',
    abortMessage: 'Play track list request was aborted',
    timeoutMessage: 'Play track list request timed out (5s)',
    validationStatuses: [400],
  })
}

export const getCurrentTime = async (): Promise<Result<number, PlaybackApiError>> => {
  return await runMappedJsonPlaybackRequest({
    url: getApiUrl('/api/playback/time'),
    init: {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    },
    schema: TimeResponseSchema,
    mapValue: (value) => value.seconds,
    fallbackMessage: 'Get current time failed',
    abortMessage: 'Get time request was aborted',
    timeoutMessage: 'Get time request timed out (5s)',
  })
}

export const getPlaybackStatus = async (): Promise<
  Result<PlaybackStatusResponse, PlaybackApiError>
> => {
  return await runJsonPlaybackRequest({
    url: getApiUrl('/api/playback/status'),
    init: {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    },
    schema: PlaybackStatusResponseSchema,
    fallbackMessage: 'Get playback status failed',
    abortMessage: 'Get playback status request was aborted',
    timeoutMessage: 'Get playback status request timed out (5s)',
  })
}
