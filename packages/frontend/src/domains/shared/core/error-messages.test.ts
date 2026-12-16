import { describe, expect, it } from 'vitest'
import { getMessage } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'
import { createActionErrorMessage } from './error-messages'

const english: SourceTranslator = (key) => getMessage('en', key)
const german: SourceTranslator = (key) => getMessage('de', key)

describe('createActionErrorMessage', () => {
  it.each([
    {
      name: 'a timeout',
      error: { type: 'TIMEOUT_ERROR', message: 'Clear queue request timed out' },
      en: 'Clear: server not responding',
      de: 'Leeren: Server antwortet nicht',
    },
    {
      name: 'a network failure',
      error: { type: 'NETWORK_ERROR', message: 'fetch failed' },
      en: 'Clear: no connection',
      de: 'Leeren: keine Verbindung',
    },
    {
      name: 'an aborted request',
      error: { type: 'ABORT_ERROR', message: 'Clear queue request was aborted' },
      en: 'Clear: cancelled',
      de: 'Leeren: abgebrochen',
    },
    {
      name: 'an unreadable response',
      error: { type: 'PARSE_ERROR', message: 'Invalid JSON response body' },
      en: 'Clear: try again',
      de: 'Leeren: erneut versuchen',
    },
    {
      name: 'a rejected request',
      error: { type: 'VALIDATION_ERROR', status: 400, message: 'enabled must be a boolean' },
      en: 'Clear: invalid request',
      de: 'Leeren: ungültige Anfrage',
    },
    {
      name: 'an unreachable music server',
      error: {
        type: 'SERVER_ERROR',
        status: 503,
        message:
          'Cannot connect to music server. Please check that Lyrion Music Server is running.',
      },
      en: 'Clear: server not reachable',
      de: 'Leeren: Server nicht erreichbar',
    },
    {
      name: 'an unreachable music server in the words of the LMS client',
      error: { type: 'SERVER_ERROR', status: 503, message: 'fetch failed' },
      en: 'Clear: server not reachable',
      de: 'Leeren: Server nicht erreichbar',
    },
    {
      name: 'a music server that did not respond',
      error: {
        type: 'SERVER_ERROR',
        status: 503,
        message: 'Music server did not respond in time. Please try again.',
      },
      en: 'Clear: server not responding',
      de: 'Leeren: Server antwortet nicht',
    },
    {
      name: 'a music server timeout in the words of the LMS client',
      error: { type: 'SERVER_ERROR', status: 503, message: 'LMS connection timeout (5s)' },
      en: 'Clear: server not responding',
      de: 'Leeren: Server antwortet nicht',
    },
    {
      name: 'a conflict with a running update',
      error: {
        type: 'SERVER_ERROR',
        status: 409,
        message: 'Radio mode is currently updating the queue. Please try again.',
      },
      en: 'Clear: try again',
      de: 'Leeren: erneut versuchen',
    },
    {
      name: 'any other server error',
      error: {
        type: 'SERVER_ERROR',
        status: 500,
        message: 'Queue operation failed. Please try again.',
      },
      en: 'Clear: failed',
      de: 'Leeren: fehlgeschlagen',
    },
  ] as const)('explains $name', ({ error, en, de }) => {
    expect(createActionErrorMessage(english, error, 'queue.error.action.clear')).toBe(en)
    expect(createActionErrorMessage(german, error, 'queue.error.action.clear')).toBe(de)
  })
})
