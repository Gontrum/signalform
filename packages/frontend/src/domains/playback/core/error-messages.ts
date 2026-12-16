import type { BaseApiError, ValidationError } from '@/domains/shared/core/api-errors'
import type { MessageKey } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'

type PlaybackOperation =
  | 'play'
  | 'next'
  | 'previous'
  | 'pause'
  | 'resume'
  | 'volume'
  | 'seek'
  | 'time'
  | 'shuffle'
  | 'repeat'

type PlaybackError = BaseApiError | ValidationError

const ACTION_KEYS: Readonly<Record<PlaybackOperation, MessageKey>> = {
  play: 'nowPlaying.error.action.play',
  next: 'nowPlaying.error.action.next',
  previous: 'nowPlaying.error.action.previous',
  pause: 'nowPlaying.error.action.pause',
  resume: 'nowPlaying.error.action.resume',
  volume: 'nowPlaying.error.action.volume',
  seek: 'nowPlaying.error.action.seek',
  time: 'nowPlaying.error.action.time',
  shuffle: 'nowPlaying.error.action.shuffle',
  repeat: 'nowPlaying.error.action.repeat',
}

const getServerReasonKey = (message: string): MessageKey => {
  if (message.includes('Cannot connect to music server')) {
    return 'nowPlaying.error.reason.unreachable'
  }

  if (message.includes('did not respond')) {
    return 'nowPlaying.error.reason.timeout'
  }

  return 'nowPlaying.error.reason.failed'
}

const getReasonKey = (error: PlaybackError): MessageKey => {
  switch (error.type) {
    case 'TIMEOUT_ERROR':
      return 'nowPlaying.error.reason.timeout'
    case 'NETWORK_ERROR':
      return 'nowPlaying.error.reason.network'
    case 'SERVER_ERROR':
      return getServerReasonKey(error.message)
    case 'VALIDATION_ERROR':
      return 'nowPlaying.error.reason.invalidRequest'
    case 'ABORT_ERROR':
      return 'nowPlaying.error.reason.cancelled'
    default:
      return 'nowPlaying.error.reason.retry'
  }
}

export const createPlaybackErrorMessage = (
  t: SourceTranslator,
  error: PlaybackError,
  operation: PlaybackOperation = 'play',
): string =>
  t('nowPlaying.error.message')
    .replace('{action}', t(ACTION_KEYS[operation]))
    .replace('{reason}', t(getReasonKey(error)))
