import { describe, expect, it } from 'vitest'
import { getMessage } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'
import { createQueueErrorMessage } from './error-messages'

const english: SourceTranslator = (key) => getMessage('en', key)
const german: SourceTranslator = (key) => getMessage('de', key)

describe('createQueueErrorMessage', () => {
  it.each([
    { operation: 'remove', en: 'Remove: no connection', de: 'Entfernen: keine Verbindung' },
    { operation: 'removeSelected', en: 'Remove: no connection', de: 'Entfernen: keine Verbindung' },
    { operation: 'reorder', en: 'Move: no connection', de: 'Verschieben: keine Verbindung' },
    { operation: 'radioMode', en: 'Radio mode: no connection', de: 'Radiomodus: keine Verbindung' },
    { operation: 'clear', en: 'Clear: no connection', de: 'Leeren: keine Verbindung' },
    { operation: 'load', en: 'Load: no connection', de: 'Laden: keine Verbindung' },
  ] as const)('names the $operation operation', ({ operation, en, de }) => {
    const error = { type: 'NETWORK_ERROR', message: 'Failed to fetch' } as const

    expect(createQueueErrorMessage(english, error, operation)).toBe(en)
    expect(createQueueErrorMessage(german, error, operation)).toBe(de)
  })

  it('replaces the server text of a rejected request', () => {
    const error = {
      type: 'VALIDATION_ERROR',
      status: 400,
      message: 'fromIndex and toIndex must be different',
    } as const

    expect(createQueueErrorMessage(english, error, 'reorder')).toBe('Move: invalid request')
    expect(createQueueErrorMessage(german, error, 'reorder')).toBe('Verschieben: ungültige Anfrage')
  })

  it('asks to try again while radio mode is busy', () => {
    const error = {
      type: 'SERVER_ERROR',
      status: 409,
      message: 'Radio mode is currently updating the queue. Please try again.',
    } as const

    expect(createQueueErrorMessage(english, error, 'radioMode')).toBe('Radio mode: try again')
    expect(createQueueErrorMessage(german, error, 'radioMode')).toBe('Radiomodus: erneut versuchen')
  })
})
