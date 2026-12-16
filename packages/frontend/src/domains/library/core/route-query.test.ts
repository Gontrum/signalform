import { describe, expect, it } from 'vitest'
import { TAG_VOCABULARY } from '@signalform/shared'
import { buildLibraryRouteQuery, parseLibraryRouteQuery } from './route-query'

describe('parseLibraryRouteQuery', () => {
  it('reads tag and text', () => {
    expect(parseLibraryRouteQuery({ tag: 'sacd', q: 'miles davis' })).toStrictEqual({
      tagId: 'sacd',
      text: 'miles davis',
    })
  })

  it('answers with the vocabulary id for an upper case tag', () => {
    expect(parseLibraryRouteQuery({ tag: 'SACD' })).toStrictEqual({ tagId: 'sacd', text: '' })
  })

  it('treats an unknown tag as no tag and keeps the text', () => {
    expect(parseLibraryRouteQuery({ tag: 'vinyl', q: 'miles' })).toStrictEqual({ text: 'miles' })
  })

  it('treats a blank tag as no tag', () => {
    expect(parseLibraryRouteQuery({ tag: '  ', q: 'miles' })).toStrictEqual({ text: 'miles' })
  })

  it('trims the text but keeps the spaces inside it', () => {
    expect(parseLibraryRouteQuery({ tag: 'hdcd', q: '  miles  davis ' })).toStrictEqual({
      tagId: 'hdcd',
      text: 'miles  davis',
    })
  })

  it('reads blank text as empty', () => {
    expect(parseLibraryRouteQuery({ tag: 'hdcd', q: ' \t ' })).toStrictEqual({
      tagId: 'hdcd',
      text: '',
    })
  })

  it('reads text without a tag', () => {
    expect(parseLibraryRouteQuery({ q: 'miles' })).toStrictEqual({ text: 'miles' })
  })

  it.each([
    ['missing', {}],
    ['undefined', { tag: undefined, q: undefined }],
    ['null', { tag: null, q: null }],
    ['an empty array', { tag: [], q: [] }],
  ])('reads %s values as no tag and no text', (_name, raw) => {
    expect(parseLibraryRouteQuery(raw)).toStrictEqual({ text: '' })
  })

  it('ignores a repeated tag', () => {
    expect(parseLibraryRouteQuery({ tag: ['sacd', 'hdcd'], q: 'miles' })).toStrictEqual({
      text: 'miles',
    })
  })

  it('ignores a repeated text', () => {
    expect(parseLibraryRouteQuery({ tag: 'sacd', q: ['miles', null] })).toStrictEqual({
      tagId: 'sacd',
      text: '',
    })
  })
})

describe('buildLibraryRouteQuery', () => {
  it('writes tag and text', () => {
    expect(buildLibraryRouteQuery({ tagId: 'sacd', text: 'miles' })).toStrictEqual({
      tag: 'sacd',
      q: 'miles',
    })
  })

  it('trims the text', () => {
    expect(buildLibraryRouteQuery({ tagId: 'sacd', text: ' miles ' })).toStrictEqual({
      tag: 'sacd',
      q: 'miles',
    })
  })

  it.each(['', '  '])('leaves out the text %j', (text) => {
    expect(buildLibraryRouteQuery({ tagId: 'sacd', text })).toStrictEqual({ tag: 'sacd' })
  })

  it.each(['', 'miles'])('writes nothing for the text %j without a tag', (text) => {
    expect(buildLibraryRouteQuery({ text })).toStrictEqual({})
  })
})

describe('library route round trip', () => {
  it.each(TAG_VOCABULARY.map((tag) => tag.id))('returns the same state for %s', (tagId) => {
    const withText = { tagId, text: 'miles davis' }
    const withoutText = { tagId, text: '' }

    expect(parseLibraryRouteQuery(buildLibraryRouteQuery(withText))).toStrictEqual(withText)
    expect(parseLibraryRouteQuery(buildLibraryRouteQuery(withoutText))).toStrictEqual(withoutText)
  })

  it('drops text that stands without a tag', () => {
    expect(parseLibraryRouteQuery(buildLibraryRouteQuery({ text: 'miles' }))).toStrictEqual({
      text: '',
    })
  })
})
