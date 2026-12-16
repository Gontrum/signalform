/**
 * TagAlbumGrid — translated visible text: source badges, "load more", the
 * empty state and the Discogs-unreachable error text.
 */
import { describe, it, expect } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import TagAlbumGrid from './TagAlbumGrid.vue'
import { setupTestEnv } from '@/test-utils'
import type { Language } from '@/types/i18n'
import type { TagAlbum } from '@/platform/api/tagsApi'
import type { TagAlbumsErrorKind } from '../core/error'

const albums: readonly TagAlbum[] = [
  {
    artist: 'Madonna',
    title: 'The Immaculate Collection',
    year: 1990,
    coverArtUrl: '/api/playback/cover?src=madonna',
    source: 'local',
    albumId: '883',
  },
  {
    artist: 'Sting',
    title: 'The Soul Cages',
    year: 1991,
    coverArtUrl: '/api/playback/cover?src=sting',
    source: 'tidal',
  },
]

type GridOverrides = {
  readonly status?: 'loading' | 'success' | 'error'
  readonly errorKind?: TagAlbumsErrorKind | null
  readonly albums?: readonly TagAlbum[]
}

const mountGrid = (language: Language, overrides: GridOverrides = {}): VueWrapper => {
  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)
  return mount(TagAlbumGrid, {
    props: {
      status: overrides.status ?? 'success',
      errorKind: overrides.errorKind ?? null,
      albums: overrides.albums ?? albums,
      hasMore: true,
      isLoadingMore: false,
      resolvingKey: null,
    },
  })
}

describe('TagAlbumGrid — translated visible text', () => {
  it.each([
    ['en', ['Local', 'Tidal'], ['Source: Local', 'Source: Tidal']],
    ['de', ['Lokal', 'Tidal'], ['Quelle: Lokal', 'Quelle: Tidal']],
  ] as const)('labels the source badges in %s', (language, texts, ariaLabels) => {
    const badges = mountGrid(language).findAll('[data-testid="quality-badge"]')

    expect(badges.map((badge) => badge.text())).toEqual(texts)
    expect(badges.map((badge) => badge.attributes('aria-label'))).toEqual(ariaLabels)
  })

  it.each([['en'], ['de']] as const)(
    'names each card by its visible title, artist and year in %s, for either source',
    (language) => {
      const cards = mountGrid(language).findAll('[data-testid="tag-album-card"]')

      expect(cards.map((card) => card.attributes('aria-label'))).toEqual([undefined, undefined])
      expect(cards.map((card) => card.findAll('p').map((line) => line.text()))).toEqual([
        ['The Immaculate Collection', 'Madonna', '1990'],
        ['The Soul Cages', 'Sting', '1991'],
      ])
    },
  )

  it('labels the load-more button in both languages', () => {
    expect(mountGrid('en').get('[data-testid="tag-albums-load-more"]').text()).toBe('Load more')
    expect(mountGrid('de').get('[data-testid="tag-albums-load-more"]').text()).toBe('Mehr laden')
  })

  it('shows the empty state text in both languages', () => {
    expect(mountGrid('en', { albums: [] }).get('[data-testid="empty-state"]').text()).toContain(
      'No albums found',
    )
    expect(mountGrid('de', { albums: [] }).get('[data-testid="empty-state"]').text()).toContain(
      'Keine Alben gefunden',
    )
  })

  it('shows the missing Discogs-token hint in both languages', () => {
    const errorProps: GridOverrides = { status: 'error', errorKind: 'discogs-config', albums: [] }

    expect(mountGrid('en', errorProps).get('[data-testid="error-state"] p').text()).toBe(
      'Add a Discogs token in Settings to load albums.',
    )
    expect(mountGrid('de', errorProps).get('[data-testid="error-state"] p').text()).toBe(
      'Trage in den Einstellungen einen Discogs-Token ein.',
    )
  })

  it('shows the Discogs-unreachable error text in both languages', () => {
    const errorProps: GridOverrides = { status: 'error', errorKind: 'discogs', albums: [] }

    expect(mountGrid('en', errorProps).get('[data-testid="error-state"] p').text()).toBe(
      'Discogs is unreachable — please try again.',
    )
    expect(mountGrid('de', errorProps).get('[data-testid="error-state"] p').text()).toBe(
      'Discogs nicht erreichbar — bitte erneut versuchen.',
    )
  })

  it.each([
    ['en', 'Try Again'],
    ['de', 'Erneut versuchen'],
  ] as const)('labels the retry button in %s', (language, label) => {
    const wrapper = mountGrid(language, { status: 'error', errorKind: 'discogs', albums: [] })

    expect(wrapper.get('[data-testid="tag-albums-retry"]').text()).toBe(label)
  })
})
