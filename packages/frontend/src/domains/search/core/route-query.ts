export type SearchRouteState = {
  readonly text: string
}

export type SearchRouteQuery = {
  readonly q?: string
  readonly full?: string
}

export const buildSearchRouteQuery = (state: SearchRouteState): SearchRouteQuery => {
  const q = state.text.trim()

  return q === '' ? {} : { q, full: 'true' }
}
