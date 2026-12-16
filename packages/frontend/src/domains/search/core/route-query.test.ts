import { describe, it, expect } from 'vitest'
import { buildSearchRouteQuery } from './route-query'

describe('buildSearchRouteQuery', () => {
  it('carries the text and marks full results when text is set', () => {
    const query = buildSearchRouteQuery({ text: 'sting' })

    expect(query).toEqual({ q: 'sting', full: 'true' })
    expect(Object.keys(query).sort()).toEqual(['full', 'q'])
  })

  it('returns an empty query when the text is empty', () => {
    const query = buildSearchRouteQuery({ text: '' })

    expect(query).toEqual({})
    expect(Object.keys(query)).toEqual([])
  })

  it('returns an empty query for whitespace-only text', () => {
    const query = buildSearchRouteQuery({ text: '  \t ' })

    expect(query).toEqual({})
    expect(Object.keys(query)).toEqual([])
  })

  it('trims surrounding whitespace from the text', () => {
    const query = buildSearchRouteQuery({ text: '  sting  ' })

    expect(query).toEqual({ q: 'sting', full: 'true' })
  })
})
