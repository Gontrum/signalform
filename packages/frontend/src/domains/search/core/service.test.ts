import { describe, it, expect } from 'vitest'
import { findExactGenreName, shouldShowTidalWarning, mapSearchErrorMessage } from './service'
import type { SearchResultsResponse } from './types'

describe('shouldShowTidalWarning', () => {
  it('returns true when tidalAvailable is false', () => {
    const response = givenResponseWithTidalAvailable(false)

    const result = shouldShowTidalWarning(response)

    expect(result).toBe(true)
  })

  it('returns false when tidalAvailable is true', () => {
    const response = givenResponseWithTidalAvailable(true)

    const result = shouldShowTidalWarning(response)

    expect(result).toBe(false)
  })

  it('returns false when tidalAvailable is undefined', () => {
    const response = givenResponseWithTidalAvailable(undefined)

    const result = shouldShowTidalWarning(response)

    expect(result).toBe(false)
  })

  it('returns false when response is null', () => {
    const result = shouldShowTidalWarning(null)

    expect(result).toBe(false)
  })

  const givenResponseWithTidalAvailable = (
    tidalAvailable: boolean | undefined,
  ): SearchResultsResponse => ({
    tracks: [],
    albums: [],
    artists: [],
    tags: [],
    query: 'test',
    totalResults: 0,
    tidalAvailable,
  })
})

describe('mapSearchErrorMessage', () => {
  it('maps TIMEOUT_ERROR to user-friendly message', () => {
    expect(mapSearchErrorMessage({ type: 'TIMEOUT_ERROR', message: '' })).toBe(
      'Request timed out - music server may be slow',
    )
  })

  it('maps NETWORK_ERROR to user-friendly message', () => {
    expect(mapSearchErrorMessage({ type: 'NETWORK_ERROR', message: '' })).toBe(
      'Cannot connect to server',
    )
  })

  it('maps SERVER_ERROR with LMS message', () => {
    expect(
      mapSearchErrorMessage({ type: 'SERVER_ERROR', status: 503, message: 'LMS not reachable' }),
    ).toBe('Music server not reachable')
  })
})

describe('findExactGenreName', () => {
  it('returns the genre that equals the query', () => {
    expect(findExactGenreName('jazz', [{ name: 'jazz' }])).toBe('jazz')
  })

  it.each([
    ['JAZZ', 'jazz'],
    ['trip hop', 'Trip-Hop'],
    ['triphop', 'Trip-Hop'],
    ['Trip-Hop', 'trip hop'],
    ['  trip   hop ', 'Trip-Hop'],
    ['musica popular', 'Música Popular'],
    ['Forró', 'forro'],
    ['drum & bass', 'drum and bass'],
    ['the blues', 'blues'],
  ])('matches "%s" and returns the genre spelling "%s"', (query, name) => {
    expect(findExactGenreName(query, [{ name }])).toBe(name)
  })

  it.each(['jaz', 'azz', 'jazz fusion'])(
    'returns undefined for the partial match "%s"',
    (query) => {
      expect(findExactGenreName(query, [{ name: 'jazz' }, { name: 'acid jazz' }])).toBeUndefined()
    },
  )

  it('finds the exact match when it is not first in the list', () => {
    const genres = [{ name: 'jazz fusion' }, { name: 'acid jazz' }, { name: 'Jazz' }]

    expect(findExactGenreName('jazz', genres)).toBe('Jazz')
  })

  it('returns undefined for an empty list', () => {
    expect(findExactGenreName('jazz', [])).toBeUndefined()
  })

  it.each(['', '   ', '-!?'])('returns undefined for the query "%s" without letters', (query) => {
    expect(findExactGenreName(query, [{ name: '---' }, { name: 'jazz' }])).toBeUndefined()
  })
})
