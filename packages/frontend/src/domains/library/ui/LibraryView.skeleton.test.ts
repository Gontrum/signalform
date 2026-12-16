import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import LibraryView from './LibraryView.vue'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import { DECADE_KEY, SORT_KEY, VIEW_MODE_KEY } from '../core/service'
import type { LibraryAlbum } from '@/platform/api/libraryApi'

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(),
  getLibraryArtists: vi.fn(),
  getLibraryGenres: vi.fn(),
  getRescanStatus: vi.fn(),
  triggerLibraryRescan: vi.fn(),
}))
vi.mock('@/platform/api/playbackApi', () => ({ playAlbum: vi.fn() }))
vi.mock('@/platform/api/queueApi', () => ({ addAlbumToQueue: vi.fn() }))
vi.mock('@/platform/api/tagsApi', () => ({ getTagAlbumsPage: vi.fn() }))
vi.mock('@/platform/api/tidalAlbumsApi', () => ({
  getTidalAlbums: vi.fn(),
  getTidalFeaturedAlbums: vi.fn(),
  resolveAlbum: vi.fn(),
}))

import { getLibraryAlbums, getLibraryArtists, getLibraryGenres } from '@/platform/api/libraryApi'
import { getTagAlbumsPage } from '@/platform/api/tagsApi'
import { getTidalAlbums, getTidalFeaturedAlbums } from '@/platform/api/tidalAlbumsApi'

enableAutoUnmount(afterEach)

const album: LibraryAlbum = {
  id: '1',
  title: 'Kid A',
  artist: 'Radiohead',
  releaseYear: 2000,
  coverArtUrl: '/cover.jpg',
}
const tidalAlbum = { id: '1.0', title: 'Amnesiac', artist: 'Radiohead', coverArtUrl: '/cover.jpg' }

const never = new Promise<never>(() => undefined)
const failed = err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' } as const)

const SKELETONS = ['album-grid-skeleton', 'album-list-skeleton', 'artist-list-skeleton'] as const

const byId = (testId: string): string => `[data-testid="${testId}"]`
const has = (wrapper: VueWrapper, testId: string): boolean => wrapper.find(byId(testId)).exists()
const skeletons = (wrapper: VueWrapper): readonly string[] =>
  SKELETONS.filter((testId) => has(wrapper, testId))
const click = async (wrapper: VueWrapper, testId: string): Promise<void> => {
  await wrapper.get(byId(testId)).trigger('click')
  await flushPromises()
}

const mountView = async (path = '/library'): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [{ path: '/library', name: 'library', component: LibraryView }],
    path,
  )
  const wrapper = mount(LibraryView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const useListView = (): void => localStorage.setItem(VIEW_MODE_KEY, 'list')

type LoadingCase = {
  readonly name: string
  readonly area: 'loading-state' | 'featured-loading-state'
  readonly skeleton: (typeof SKELETONS)[number]
  readonly toggle: boolean
  readonly open: () => Promise<VueWrapper>
}

const openLocal = async (): Promise<VueWrapper> => {
  vi.mocked(getLibraryAlbums).mockReturnValue(never)
  return await mountView()
}
const openArtists = async (): Promise<VueWrapper> => {
  vi.mocked(getLibraryArtists).mockReturnValue(never)
  const wrapper = await mountView()
  await click(wrapper, 'browse-mode-artists')
  return wrapper
}
const openTidal = async (): Promise<VueWrapper> => {
  vi.mocked(getTidalAlbums).mockReturnValue(never)
  const wrapper = await mountView()
  await click(wrapper, 'source-tidal')
  return wrapper
}
const openFeatured = async (): Promise<VueWrapper> => {
  vi.mocked(getTidalAlbums).mockResolvedValue(ok({ albums: [], totalCount: 0 }))
  vi.mocked(getTidalFeaturedAlbums).mockReturnValue(never)
  const wrapper = await mountView()
  await click(wrapper, 'source-tidal')
  return wrapper
}
const openTag = async (): Promise<VueWrapper> => {
  vi.mocked(getTagAlbumsPage).mockReturnValue(never)
  return await mountView('/library?tag=sacd')
}
const inListView =
  (open: () => Promise<VueWrapper>): (() => Promise<VueWrapper>) =>
  async () => {
    useListView()
    return await open()
  }

const loadingCases: readonly LoadingCase[] = [
  {
    name: 'local grid',
    area: 'loading-state',
    skeleton: 'album-grid-skeleton',
    toggle: true,
    open: openLocal,
  },
  {
    name: 'local list',
    area: 'loading-state',
    skeleton: 'album-list-skeleton',
    toggle: true,
    open: inListView(openLocal),
  },
  {
    name: 'artists from the grid view',
    area: 'loading-state',
    skeleton: 'artist-list-skeleton',
    toggle: false,
    open: openArtists,
  },
  {
    name: 'artists from the list view',
    area: 'loading-state',
    skeleton: 'artist-list-skeleton',
    toggle: false,
    open: inListView(openArtists),
  },
  {
    name: 'Tidal grid',
    area: 'loading-state',
    skeleton: 'album-grid-skeleton',
    toggle: false,
    open: openTidal,
  },
  {
    name: 'Tidal list',
    area: 'loading-state',
    skeleton: 'album-list-skeleton',
    toggle: false,
    open: inListView(openTidal),
  },
  {
    name: 'Tidal featured',
    area: 'featured-loading-state',
    skeleton: 'album-grid-skeleton',
    toggle: false,
    open: openFeatured,
  },
  {
    name: 'Tidal featured from the list view',
    area: 'featured-loading-state',
    skeleton: 'album-grid-skeleton',
    toggle: false,
    open: inListView(openFeatured),
  },
  {
    name: 'format tag from the list view',
    area: 'loading-state',
    skeleton: 'album-grid-skeleton',
    toggle: false,
    open: inListView(openTag),
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  setupTestEnv()
  vi.mocked(getLibraryAlbums).mockResolvedValue(ok({ albums: [album], hasMore: false }))
  vi.mocked(getLibraryArtists).mockResolvedValue(
    ok({ artists: [{ id: 'a1', name: 'Radiohead' }], hasMore: false }),
  )
  vi.mocked(getLibraryGenres).mockResolvedValue(ok([]))
  vi.mocked(getTidalAlbums).mockResolvedValue(ok({ albums: [tidalAlbum], totalCount: 1 }))
  vi.mocked(getTidalFeaturedAlbums).mockResolvedValue(ok({ albums: [tidalAlbum], totalCount: 1 }))
})

describe.each(loadingCases)('LibraryView loading: $name', ({ area, skeleton, toggle, open }) => {
  it('shows only the matching skeleton, with nothing to focus', async () => {
    const wrapper = await open()

    expect(skeletons(wrapper)).toEqual([skeleton])
    const region = wrapper.get(byId(area))
    expect(region.find(byId(skeleton)).exists()).toBe(true)
    expect(region.get(byId(skeleton)).element.closest('[aria-hidden="true"]')).not.toBe(null)
    expect(region.findAll('button, a, input, [tabindex], .animate-spin')).toHaveLength(0)
  })

  it.each([
    ['en', 'Loading…'],
    ['de', 'Wird geladen…'],
  ] as const)('announces itself exactly once in %s', async (language, text) => {
    const wrapper = await open()
    useI18nStore().setLanguage(language)
    await flushPromises()

    expect(
      wrapper
        .get(byId(area))
        .findAll('[role="status"]')
        .map((status) => status.text()),
    ).toEqual([text])
  })

  it(`${toggle ? 'keeps' : 'hides'} the view toggle`, async () => {
    expect(has(await open(), 'view-toggle')).toBe(toggle)
  })
})

describe('LibraryView skeleton size', () => {
  it.each([
    { name: 'grid', index: 0, part: 'skeleton-cover', least: 6 },
    { name: 'list', index: 1, part: 'skeleton-row', least: 8 },
    { name: 'artists', index: 2, part: 'skeleton-row', least: 8 },
  ])('draws at least $least placeholders for the $name', async ({ index, part, least }) => {
    const wrapper = await loadingCases[index]!.open()

    expect(wrapper.findAll(byId(part)).length).toBeGreaterThanOrEqual(least)
  })
})

describe('LibraryView without a skeleton', () => {
  it.each([
    { state: 'error', result: failed, shown: 'error-state' },
    { state: 'empty', result: ok({ albums: [], hasMore: false }), shown: 'empty-state' },
    { state: 'success', result: ok({ albums: [album], hasMore: false }), shown: 'album-grid' },
  ])('local albums on $state', async ({ result, shown }) => {
    vi.mocked(getLibraryAlbums).mockResolvedValue(result)
    const wrapper = await mountView()

    expect(has(wrapper, shown)).toBe(true)
    expect(skeletons(wrapper)).toEqual([])
  })

  it('local list on success', async () => {
    useListView()
    const wrapper = await mountView()

    expect(has(wrapper, 'album-list')).toBe(true)
    expect(skeletons(wrapper)).toEqual([])
  })

  it.each([
    { state: 'error', result: failed, shown: 'error-state' },
    { state: 'empty', result: ok({ artists: [], hasMore: false }), shown: 'artists-empty-state' },
    {
      state: 'success',
      result: ok({ artists: [{ id: 'a1', name: 'Radiohead' }], hasMore: false }),
      shown: 'artist-list',
    },
  ])('artists on $state', async ({ result, shown }) => {
    vi.mocked(getLibraryArtists).mockResolvedValue(result)
    const wrapper = await mountView()
    await click(wrapper, 'browse-mode-artists')

    expect(has(wrapper, shown)).toBe(true)
    expect(skeletons(wrapper)).toEqual([])
  })

  it.each([
    { state: 'error', result: failed, shown: 'error-state' },
    { state: 'success', result: ok({ albums: [tidalAlbum], totalCount: 1 }), shown: 'album-grid' },
  ])('Tidal albums on $state', async ({ result, shown }) => {
    vi.mocked(getTidalAlbums).mockResolvedValue(result)
    const wrapper = await mountView()
    await click(wrapper, 'source-tidal')

    expect(has(wrapper, shown)).toBe(true)
    expect(skeletons(wrapper)).toEqual([])
  })

  it.each([
    { state: 'error', result: failed, shown: 'tidal-empty-state' },
    { state: 'empty', result: ok({ albums: [], totalCount: 0 }), shown: 'featured-album-grid' },
    {
      state: 'success',
      result: ok({ albums: [tidalAlbum], totalCount: 1 }),
      shown: 'featured-album-grid',
    },
  ])('featured albums on $state', async ({ result, shown }) => {
    vi.mocked(getTidalAlbums).mockResolvedValue(ok({ albums: [], totalCount: 0 }))
    vi.mocked(getTidalFeaturedAlbums).mockResolvedValue(result)
    const wrapper = await mountView()
    await click(wrapper, 'source-tidal')

    expect(has(wrapper, shown)).toBe(true)
    expect(skeletons(wrapper)).toEqual([])
    expect(has(wrapper, 'featured-loading-state')).toBe(false)
  })
})

describe('LibraryView headings while loading', () => {
  it.each([
    { sort: 'year-newest', decade: 'all', open: openLocal, count: 1 },
    { sort: 'year-newest', decade: 'all', open: inListView(openLocal), count: 1 },
    { sort: 'artist-az', decade: '2010s', open: openLocal, count: 1 },
    { sort: 'artist-az', decade: 'all', open: openLocal, count: 0 },
    { sort: 'artist-az', decade: 'all', open: inListView(openLocal), count: 0 },
    { sort: 'year-newest', decade: 'all', open: openArtists, count: 0 },
    { sort: 'year-newest', decade: 'all', open: openTidal, count: 0 },
    { sort: 'year-newest', decade: 'all', open: openFeatured, count: 0 },
    { sort: 'year-newest', decade: 'all', open: openTag, count: 0 },
  ])(
    'reserves $count year headings for $sort and $decade (case %#)',
    async ({ sort, decade, open, count }) => {
      sessionStorage.setItem(SORT_KEY, sort)
      sessionStorage.setItem(DECADE_KEY, decade)
      const wrapper = await open()

      expect(skeletons(wrapper)).toHaveLength(1)
      expect(wrapper.findAll(byId('skeleton-heading'))).toHaveLength(count)
    },
  )

  it.each([
    ['en', 'New on Tidal'],
    ['de', 'Neu bei Tidal'],
  ] as const)('shows the real featured heading in %s', async (language, text) => {
    const wrapper = await openFeatured()
    useI18nStore().setLanguage(language)
    await flushPromises()

    expect(
      wrapper.findAll(`${byId('tidal-featured-section')} h2`).map((heading) => heading.text()),
    ).toEqual([text])
  })
})
