import { describe, expect, it } from 'vitest'
import { showsViewToggle, showsTidalFeatured } from './service'

describe('showsTidalFeatured', () => {
  it('offers the featured row when Tidal holds no favourites', () => {
    expect(showsTidalFeatured('tidal', 0)).toBe(true)
  })

  it('shows the favourites themselves as soon as there is one', () => {
    expect(showsTidalFeatured('tidal', 1)).toBe(false)
  })

  it('leaves an empty local library to its own empty state', () => {
    expect(showsTidalFeatured('local', 0)).toBe(false)
  })
})

describe('showsViewToggle', () => {
  const toggle = (
    overrides: Partial<Parameters<typeof showsViewToggle>[0]> = {},
  ): ReturnType<typeof showsViewToggle> =>
    showsViewToggle({
      status: 'success',
      artistBrowser: false,
      emptyLibrary: false,
      tidalFeatured: false,
      ...overrides,
    })

  it('claims the states no earlier branch of the chain takes', () => {
    expect(toggle()).toBe(true)
  })

  it('stays while local albums are loading', () => {
    expect(toggle({ status: 'loading' })).toBe(true)
  })

  it('stays hidden while Tidal loads without any albums', () => {
    expect(toggle({ status: 'loading', tidalFeatured: true })).toBe(false)
  })

  it('stays hidden while the artist browser is loading', () => {
    expect(toggle({ status: 'loading', artistBrowser: true })).toBe(false)
  })

  it('yields to the error message after a failed request', () => {
    expect(toggle({ status: 'error' })).toBe(false)
  })

  it('yields to the artist browser, which has no grid to toggle', () => {
    expect(toggle({ artistBrowser: true })).toBe(false)
  })

  it('yields to the empty library state', () => {
    expect(toggle({ emptyLibrary: true })).toBe(false)
  })

  it('yields to the Tidal featured row', () => {
    expect(toggle({ tidalFeatured: true })).toBe(false)
  })

  it('stays away while two branches claim the screen at once', () => {
    expect(toggle({ status: 'error', tidalFeatured: true })).toBe(false)
  })
})
