import { describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import TagAlbumGrid from './TagAlbumGrid.vue'
import { setupTestEnv } from '@/test-utils'
import type { Language } from '@/types/i18n'
import type { TagAlbum } from '@/platform/api/tagsApi'

const album: TagAlbum = {
  artist: 'Sting',
  title: 'The Soul Cages',
  year: 1991,
  coverArtUrl: '/cover.jpg',
  source: 'tidal',
}

type State = {
  readonly status: 'loading' | 'success' | 'error'
  readonly albums?: readonly TagAlbum[]
}

const mountGrid = (state: State, language: Language = 'en'): VueWrapper => {
  setupTestEnv().setLanguage(language)
  return mount(TagAlbumGrid, {
    props: {
      status: state.status,
      errorKind: state.status === 'error' ? 'discogs' : null,
      albums: state.albums ?? [],
      hasMore: false,
      isLoadingMore: false,
      resolvingKey: null,
    },
  })
}

describe('TagAlbumGrid while loading', () => {
  it('shows six album tiles without a heading and nothing to focus', () => {
    const area = mountGrid({ status: 'loading' }).get('[data-testid="loading-state"]')

    expect(area.findAll('[data-testid="skeleton-cover"]')).toHaveLength(6)
    expect(area.find('[data-testid="skeleton-heading"]').exists()).toBe(false)
    expect(area.find('.animate-spin').exists()).toBe(false)
    expect(area.findAll('button, a, input, [tabindex]')).toHaveLength(0)
  })

  it.each([
    ['en', 'Loading…'],
    ['de', 'Wird geladen…'],
  ] as const)('announces itself exactly once in %s', (language, text) => {
    const wrapper = mountGrid({ status: 'loading' }, language)

    expect(wrapper.findAll('[role="status"]').map((status) => status.text())).toEqual([text])
  })

  it.each<readonly [string, State, string]>([
    ['error', { status: 'error' }, 'error-state'],
    ['empty', { status: 'success' }, 'empty-state'],
    ['success', { status: 'success', albums: [album] }, 'tag-albums-grid'],
  ])('shows no skeleton on %s', (_name, state, shown) => {
    const wrapper = mountGrid(state)

    expect(wrapper.find(`[data-testid="${shown}"]`).exists()).toBe(true)
    expect(wrapper.find('[data-testid="album-grid-skeleton"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(false)
  })
})
