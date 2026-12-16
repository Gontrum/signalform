import { describe, expect, it } from 'vitest'
import { getMessage } from '@/i18n'
import {
  buildFilterSummary,
  libraryControlVisibility,
  showsDecadeScopeNotice,
  showsEmptyLibrary,
  showsLoadMore,
  showsRecentlyAddedCapNotice,
  showsViewToggle,
} from './service'
import type { BrowseMode, Source } from './types'

describe('libraryControlVisibility with a tag', () => {
  const visibility = (
    source: Source,
    mode: BrowseMode,
    activeTagId?: string,
  ): ReturnType<typeof libraryControlVisibility> =>
    libraryControlVisibility({
      source,
      mode,
      artistStatus: 'success',
      artistCount: 0,
      activeTagId,
    })

  it('shows the tag list beside the album controls for local albums', () => {
    expect(visibility('local', 'albums', 'sacd')).toEqual({
      albumControls: true,
      browseModeToggle: true,
      artistBrowser: false,
      emptyArtists: false,
      tagBrowser: true,
    })
  })

  it('shows no tag list without an active tag', () => {
    expect(visibility('local', 'albums')).toEqual({
      albumControls: true,
      browseModeToggle: true,
      artistBrowser: false,
      emptyArtists: false,
      tagBrowser: false,
    })
  })

  it('ignores the tag in artist mode', () => {
    expect(visibility('local', 'artists', 'sacd')).toEqual({
      albumControls: false,
      browseModeToggle: true,
      artistBrowser: true,
      emptyArtists: true,
      tagBrowser: false,
    })
  })

  it.each<BrowseMode>(['albums', 'artists'])('ignores the tag for Tidal in %s mode', (mode) => {
    expect(visibility('tidal', mode, 'sacd')).toEqual({
      albumControls: false,
      browseModeToggle: false,
      artistBrowser: false,
      emptyArtists: false,
      tagBrowser: false,
    })
  })
})

describe.each([
  { tagBrowser: undefined, shown: true },
  { tagBrowser: false, shown: true },
  { tagBrowser: true, shown: false },
])('album list states with tagBrowser $tagBrowser', ({ tagBrowser, shown }) => {
  it.each(['success', 'loading'] as const)(
    `answers ${shown} for the view toggle on %s`,
    (status) => {
      expect(
        showsViewToggle({
          status,
          artistBrowser: false,
          emptyLibrary: false,
          tidalFeatured: false,
          tagBrowser,
        }),
      ).toBe(shown)
    },
  )

  it(`answers ${shown} for the empty library`, () => {
    expect(showsEmptyLibrary('local', 'success', 0, false, tagBrowser)).toBe(shown)
  })

  it(`answers ${shown} for load more`, () => {
    expect(showsLoadMore('local', 'success', true, tagBrowser)).toBe(shown)
  })

  it(`answers ${shown} for the recently added cap notice`, () => {
    expect(
      showsRecentlyAddedCapNotice({
        albumControls: true,
        status: 'success',
        sort: 'recently-added',
        albumCount: 100,
        tagBrowser,
      }),
    ).toBe(shown)
  })

  it(`answers ${shown} for the decade scope notice`, () => {
    expect(
      showsDecadeScopeNotice({
        albumControls: true,
        status: 'success',
        decade: '1990s',
        albumCount: 24,
        tagBrowser,
      }),
    ).toBe(shown)
  })
})

describe('buildFilterSummary with a format', () => {
  const summary = (language: 'en' | 'de', formatSummary?: string): string =>
    buildFilterSummary({
      sortLabel: getMessage(language, 'library.sort.artistAz'),
      decadeLabel: getMessage(language, 'library.decade1990s'),
      genreName: 'Rock',
      noFilterLabel: getMessage(language, 'library.filterSummaryNone'),
      formatSummary,
    })

  it.each(['en', 'de'] as const)('names only the format in %s', (language) => {
    const format = getMessage(language, 'library.filterSummaryFormat').replace('{format}', 'SACD')

    expect(summary(language, format)).toBe('Format: SACD')
  })

  it('names the format alone when nothing else is filtered', () => {
    expect(
      buildFilterSummary({
        sortLabel: 'Artist A–Z',
        noFilterLabel: 'All albums',
        formatSummary: 'Format: HDCD',
      }),
    ).toBe('Format: HDCD')
  })

  it('returns to the kept sort, decade and genre without a format', () => {
    expect(summary('en')).toBe('Artist A–Z · 90s · Rock')
    expect(summary('de')).toBe('Künstler A–Z · 90er · Rock')
  })

  it('treats an empty format as no format', () => {
    expect(summary('en', '')).toBe('Artist A–Z · 90s · Rock')
  })
})

describe('library.formatFilterLabel', () => {
  it.each(['en', 'de'] as const)('reads "Format" in %s', (language) => {
    expect(getMessage(language, 'library.formatFilterLabel')).toBe('Format')
  })
})
