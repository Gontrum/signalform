import { createActionErrorMessage, type ActionError } from '@/domains/shared/core/error-messages'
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

export const createPlaybackErrorMessage = (
  t: SourceTranslator,
  error: ActionError,
  operation: PlaybackOperation = 'play',
): string => createActionErrorMessage(t, error, ACTION_KEYS[operation])
