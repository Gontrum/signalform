import { describe, expect, it } from 'vitest'
import { getMessage } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'
import { createPlaybackErrorMessage } from './error-messages'

const english: SourceTranslator = (key) => getMessage('en', key)
const german: SourceTranslator = (key) => getMessage('de', key)

describe('createPlaybackErrorMessage', () => {
  it.each([
    {
      name: 'a timeout',
      error: { type: 'TIMEOUT_ERROR', message: 'Playback request timed out (5s)' },
      en: 'Play: server not responding',
      de: 'Abspielen: Server antwortet nicht',
    },
    {
      name: 'a network failure',
      error: { type: 'NETWORK_ERROR', message: 'Network request failed' },
      en: 'Play: no connection',
      de: 'Abspielen: keine Verbindung',
    },
    {
      name: 'an unreachable music server',
      error: { type: 'SERVER_ERROR', status: 503, message: 'Cannot connect to music server' },
      en: 'Play: server not reachable',
      de: 'Abspielen: Server nicht erreichbar',
    },
    {
      name: 'a music server that did not respond',
      error: { type: 'SERVER_ERROR', status: 503, message: 'Music server did not respond in time' },
      en: 'Play: server not responding',
      de: 'Abspielen: Server antwortet nicht',
    },
    {
      name: 'any other server error',
      error: { type: 'SERVER_ERROR', status: 500, message: 'Internal server error' },
      en: 'Play: failed',
      de: 'Abspielen: fehlgeschlagen',
    },
    {
      name: 'a validation error',
      error: { type: 'VALIDATION_ERROR', status: 400, message: 'Track URL is invalid' },
      en: 'Play: invalid request',
      de: 'Abspielen: ungültige Anfrage',
    },
    {
      name: 'an aborted request',
      error: { type: 'ABORT_ERROR', message: 'Request aborted' },
      en: 'Play: cancelled',
      de: 'Abspielen: abgebrochen',
    },
    {
      name: 'an unreadable response',
      error: { type: 'PARSE_ERROR', message: 'Invalid response' },
      en: 'Play: try again',
      de: 'Abspielen: erneut versuchen',
    },
  ] as const)('names the play operation by default and explains $name', ({ error, en, de }) => {
    expect(createPlaybackErrorMessage(english, error)).toBe(en)
    expect(createPlaybackErrorMessage(german, error)).toBe(de)
  })

  it.each([
    { operation: 'play', en: 'Play: no connection', de: 'Abspielen: keine Verbindung' },
    { operation: 'next', en: 'Next: no connection', de: 'Weiter: keine Verbindung' },
    {
      operation: 'previous',
      en: 'Previous: no connection',
      de: 'Zurück: keine Verbindung',
    },
    { operation: 'pause', en: 'Pause: no connection', de: 'Pause: keine Verbindung' },
    { operation: 'resume', en: 'Resume: no connection', de: 'Fortsetzen: keine Verbindung' },
    { operation: 'volume', en: 'Volume: no connection', de: 'Lautstärke: keine Verbindung' },
    { operation: 'seek', en: 'Seek: no connection', de: 'Spulen: keine Verbindung' },
    { operation: 'time', en: 'Position: no connection', de: 'Laufzeit: keine Verbindung' },
    { operation: 'shuffle', en: 'Shuffle: no connection', de: 'Zufall: keine Verbindung' },
    { operation: 'repeat', en: 'Repeat: no connection', de: 'Wiederholen: keine Verbindung' },
  ] as const)('names the $operation operation', ({ operation, en, de }) => {
    const error = { type: 'NETWORK_ERROR', message: 'ECONNREFUSED' } as const

    expect(createPlaybackErrorMessage(english, error, operation)).toBe(en)
    expect(createPlaybackErrorMessage(german, error, operation)).toBe(de)
  })

  it('explains a rejected volume without naming a track', () => {
    const error = { type: 'VALIDATION_ERROR', status: 400, message: 'Invalid level' } as const

    expect(createPlaybackErrorMessage(english, error, 'volume')).toBe('Volume: invalid request')
    expect(createPlaybackErrorMessage(german, error, 'volume')).toBe(
      'Lautstärke: ungültige Anfrage',
    )
  })

  it('reads the server message only for server errors', () => {
    const error = { type: 'NETWORK_ERROR', message: 'Cannot connect to music server' } as const

    expect(createPlaybackErrorMessage(english, error, 'repeat')).toBe('Repeat: no connection')
    expect(createPlaybackErrorMessage(german, error, 'repeat')).toBe(
      'Wiederholen: keine Verbindung',
    )
  })
})
