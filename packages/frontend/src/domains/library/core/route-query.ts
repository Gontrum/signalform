import { findTag } from '@signalform/shared'

export type RawQueryValue = string | null | undefined | ReadonlyArray<string | null>

export type LibraryRouteState = {
  readonly tagId?: string
  readonly text: string
}

export type LibraryRouteQuery = {
  readonly tag?: string
  readonly q?: string
}

// useTagAlbums reads the same URL and also ignores repeated parameters.
const singleValue = (raw: RawQueryValue): string => (typeof raw === 'string' ? raw : '')

export const parseLibraryRouteQuery = (raw: {
  readonly tag?: RawQueryValue
  readonly q?: RawQueryValue
}): LibraryRouteState => {
  const tagId = findTag(singleValue(raw.tag))?.id
  const text = singleValue(raw.q).trim()

  return tagId === undefined ? { text } : { tagId, text }
}

export const buildLibraryRouteQuery = (state: LibraryRouteState): LibraryRouteQuery => {
  if (state.tagId === undefined) {
    return {}
  }

  const q = state.text.trim()

  return q === '' ? { tag: state.tagId } : { tag: state.tagId, q }
}
