import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { RouterView, type Router } from 'vue-router'
import { err, ok, type Result } from '@signalform/shared'
import LibraryView from './LibraryView.vue'
import { createDeferred, createTestRouter, openLibraryFilters, setupTestEnv } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import type { LibraryAlbum } from '@/platform/api/libraryApi'
import type { TagAlbum, TagAlbumsPage, TagsApiError } from '@/platform/api/tagsApi'

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): {
    readonly isPhone: typeof isPhone
    readonly isTablet: ReturnType<typeof ref<boolean>>
    readonly isDesktop: ReturnType<typeof ref<boolean>>
  } => ({ isPhone, isTablet: ref(false), isDesktop: ref(true) }),
}))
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
  coverArtUrl: 'http://localhost:9000/music/1/cover.jpg',
}

const tagAlbum = (title: string): TagAlbum => ({
  artist: 'Miles Davis',
  title,
  year: 1959,
  coverArtUrl: '/cover.jpg',
  source: 'local',
  albumId: '77',
})

type TagResult = Result<TagAlbumsPage, TagsApiError>

const tagPage = (title: string): TagResult =>
  ok({ albums: [tagAlbum(title)], hasMore: false, totalCandidates: 1 })

const byId = (testId: string): string => `[data-testid="${testId}"]`
const has = (wrapper: VueWrapper, testId: string): boolean => wrapper.find(byId(testId)).exists()
const text = (wrapper: VueWrapper, testId: string): string => wrapper.get(byId(testId)).text()
const click = async (wrapper: VueWrapper, testId: string): Promise<void> => {
  await wrapper.get(byId(testId)).trigger('click')
  await flushPromises()
}
const tagTitles = (wrapper: VueWrapper): readonly string[] =>
  wrapper.findAll(byId('tag-album-title')).map((title) => title.text())
const url = (router: Router): string => router.currentRoute.value.fullPath
const field = (wrapper: VueWrapper): HTMLInputElement =>
  wrapper.get<HTMLInputElement>(byId('library-search-input')).element
const type = async (wrapper: VueWrapper, value: string): Promise<void> => {
  await wrapper.get(byId('library-search-input')).setValue(value)
  await flushPromises()
}
const tagRequests = (): ReadonlyArray<readonly unknown[]> =>
  vi.mocked(getTagAlbumsPage).mock.calls.map(([tag, q]) => [tag, q])
const back = async (router: Router): Promise<void> => {
  const arrived = new Promise<void>((resolve) => {
    const stop = router.afterEach(() => {
      stop()
      resolve()
    })
  })
  router.back()
  await arrived
  await flushPromises()
}

const mountApp = async (
  path = '/library',
): Promise<{ readonly wrapper: VueWrapper; readonly router: Router }> => {
  const router = await createTestRouter(
    [
      { path: '/library', name: 'library', component: LibraryView },
      { path: '/playlists', name: 'playlists', component: { template: '<div />' } },
      {
        path: '/album/:albumId',
        name: 'album-detail',
        component: { template: '<div data-testid="album-page" />' },
      },
    ],
    path,
  )
  const wrapper = mount(RouterView, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  setupTestEnv()
  isPhone.value = false
  vi.mocked(getLibraryAlbums).mockResolvedValue(ok({ albums: [album], hasMore: true }))
  vi.mocked(getLibraryArtists).mockResolvedValue(
    ok({ artists: [{ id: 'a1', name: 'Radiohead' }], hasMore: false }),
  )
  vi.mocked(getLibraryGenres).mockResolvedValue(ok([{ id: 153, name: 'Rock', albumCount: 81 }]))
  vi.mocked(getTidalAlbums).mockResolvedValue(ok({ albums: [], totalCount: 0 }))
  vi.mocked(getTidalFeaturedAlbums).mockResolvedValue(ok({ albums: [], totalCount: 0 }))
  vi.mocked(getTagAlbumsPage).mockImplementation(async (tag) => tagPage(`Album in ${tag}`))
})

const HIDDEN_WITH_TAG = [
  'sort-chip-row',
  'decade-chip-row',
  'genre-chips',
  'genre-filter-input',
  'view-toggle',
  'load-more-button',
  'decade-scope-notice',
  'album-grid',
] as const

const presence = (wrapper: VueWrapper): readonly string[] =>
  HIDDEN_WITH_TAG.filter((testId) => has(wrapper, testId))

describe('LibraryView — albums by format tag', () => {
  it.each([
    {
      language: 'en',
      row: 'Format',
      summary: 'Format: SACD',
      name: 'Sort and filter: Format: SACD',
      placeholder: 'Search in SACD',
      clear: 'Clear all filters',
    },
    {
      language: 'de',
      row: 'Format',
      summary: 'Format: SACD',
      name: 'Sortieren und filtern: Format: SACD',
      placeholder: 'In SACD suchen',
      clear: 'Alle Filter zurücksetzen',
    },
  ] as const)('speaks $language throughout', async (expected) => {
    useI18nStore().setLanguage(expected.language)
    const { wrapper } = await mountApp()
    await openLibraryFilters(wrapper)

    expect(wrapper.get(byId('tag-chip-row')).attributes('aria-label')).toBe(expected.row)
    expect(text(wrapper, 'tag-chip-half-speed-mastered')).toBe('Half-Speed Mastered')

    await click(wrapper, 'tag-chip-sacd')

    expect(text(wrapper, 'filter-summary-text')).toBe(expected.summary)
    expect(wrapper.get(byId('filter-summary')).attributes('aria-label')).toBe(expected.name)
    expect(field(wrapper).placeholder).toBe(expected.placeholder)
    expect(wrapper.get(byId('filter-summary-clear')).attributes('aria-label')).toBe(expected.clear)
    expect(text(wrapper, 'clear-all-filters')).toBe(`× ${expected.clear}`)
  })

  it.each([
    { where: 'sheet', phone: true, container: 'filter-sheet' },
    { where: 'popover', phone: false, container: 'filter-popover' },
  ])('offers the formats below the genres in the $where, which stays open', async (scenario) => {
    isPhone.value = scenario.phone
    const { wrapper, router } = await mountApp()
    await openLibraryFilters(wrapper)

    const container = wrapper.get(byId(scenario.container)).element
    const genre = wrapper.get(byId('genre-filter-input')).element
    const row = wrapper.get(byId('tag-chip-row')).element
    expect(container.contains(row)).toBe(true)
    expect(genre.compareDocumentPosition(row)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

    await click(wrapper, 'tag-chip-hdcd')
    expect(url(router)).toBe('/library?tag=hdcd')
    expect(has(wrapper, scenario.container)).toBe(true)
    expect(wrapper.get(byId('tag-chip-hdcd')).attributes('aria-pressed')).toBe('true')

    await click(wrapper, 'tag-chip-hdcd')
    expect(url(router)).toBe('/library')
    expect(has(wrapper, scenario.container)).toBe(true)
    expect(has(wrapper, 'album-grid')).toBe(true)
  })

  it('runs the format row to the same edges as the sort row in the sheet', async () => {
    isPhone.value = true
    const { wrapper } = await mountApp()
    await openLibraryFilters(wrapper)

    const classesOf = (testId: string): readonly string[] =>
      [...wrapper.get(byId(testId)).classes()].sort()
    expect(classesOf('tag-chip-row')).toEqual(classesOf('sort-chip-row'))
  })

  it('replaces the album list and its controls, then brings them back unchanged', async () => {
    sessionStorage.setItem('library-decade-filter', '2000s')
    const { wrapper } = await mountApp()
    await openLibraryFilters(wrapper)
    expect(presence(wrapper)).toEqual([...HIDDEN_WITH_TAG])

    await click(wrapper, 'tag-chip-sacd')
    expect(presence(wrapper)).toEqual([])
    expect(tagTitles(wrapper)).toEqual(['Album in sacd'])
    expect(tagRequests()).toEqual([['sacd', '']])
    expect(getLibraryAlbums).toHaveBeenCalledTimes(1)

    await click(wrapper, 'tag-chip-sacd')
    expect(presence(wrapper)).toEqual([...HIDDEN_WITH_TAG])
    expect(text(wrapper, 'filter-summary-text')).toBe('Artist A–Z · 2000s')
    expect(getLibraryAlbums).toHaveBeenCalledTimes(2)
    expect(vi.mocked(getLibraryAlbums).mock.calls[1]?.[2]).toMatchObject({ decade: '2000s' })
  })

  it.each(['filter-summary-clear', 'clear-all-filters'])('returns through %s', async (testId) => {
    const { wrapper, router } = await mountApp('/library?tag=sacd&q=miles')
    await openLibraryFilters(wrapper)

    await click(wrapper, testId)

    expect(url(router)).toBe('/library')
    expect(field(wrapper).value).toBe('')
    expect(has(wrapper, 'album-grid')).toBe(true)
    expect(has(wrapper, testId)).toBe(false)
  })

  it.each([
    { state: 'loading', result: new Promise<never>(() => undefined) },
    {
      state: 'failed',
      result: Promise.resolve(
        err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' } as const),
      ),
    },
    { state: 'empty', result: Promise.resolve(ok({ albums: [], hasMore: false })) },
  ])('shows the tag list over a $state library', async ({ result }) => {
    vi.mocked(getLibraryAlbums).mockReturnValue(result)
    const { wrapper } = await mountApp()
    await openLibraryFilters(wrapper)

    await click(wrapper, 'tag-chip-sacd')

    expect(tagTitles(wrapper)).toEqual(['Album in sacd'])
    expect(
      ['loading-state', 'error-state', 'empty-state'].filter((testId) => has(wrapper, testId)),
    ).toEqual([])
  })

  it('opens directly from a link without asking for local albums', async () => {
    const { wrapper } = await mountApp('/library?tag=sacd&q=miles')

    expect(tagTitles(wrapper)).toEqual(['Album in sacd'])
    expect(field(wrapper).value).toBe('miles')
    expect(tagRequests()).toEqual([['sacd', 'miles']])
    expect(getLibraryAlbums).not.toHaveBeenCalled()
  })

  it('shows the normal library for an unknown tag', async () => {
    const { wrapper } = await mountApp('/library?tag=vinyl')

    expect(has(wrapper, 'album-grid')).toBe(true)
    expect(text(wrapper, 'filter-summary-text')).toBe('Artist A–Z · All albums')
    expect(getTagAlbumsPage).not.toHaveBeenCalled()
  })

  it('narrows the tag list on Enter, not while typing', async () => {
    const { wrapper, router } = await mountApp('/library?tag=sacd')
    expect(wrapper.get(byId('library-search-input')).attributes('enterkeyhint')).toBe('search')

    await type(wrapper, 'mil')
    await type(wrapper, 'miles')
    expect(tagRequests()).toEqual([['sacd', '']])
    expect(url(router)).toBe('/library?tag=sacd')

    await wrapper.get(byId('library-search-input')).trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(url(router)).toBe('/library?tag=sacd&q=miles')
    expect(tagRequests()).toEqual([
      ['sacd', ''],
      ['sacd', 'miles'],
    ])

    await type(wrapper, '')
    expect(url(router)).toBe('/library?tag=sacd')
    expect(tagRequests()).toHaveLength(3)
    expect(tagRequests()[2]).toEqual(['sacd', ''])
    expect(getLibraryAlbums).not.toHaveBeenCalled()
  })

  it('leaves the Enter that ends an IME composition alone', async () => {
    const { wrapper, router } = await mountApp('/library?tag=sacd')
    await type(wrapper, 'miles')

    await wrapper
      .get(byId('library-search-input'))
      .trigger('keydown', { key: 'Enter', isComposing: true })
    await flushPromises()

    expect(url(router)).toBe('/library?tag=sacd')
  })

  it('carries the text into the tag, keeps it on leaving, and gives no key hint there', async () => {
    const { wrapper, router } = await mountApp()
    expect(wrapper.get(byId('library-search-input')).attributes('enterkeyhint')).toBeUndefined()
    await type(wrapper, 'miles')
    expect(url(router)).toBe('/library')
    await openLibraryFilters(wrapper)

    await click(wrapper, 'tag-chip-sacd')
    expect(url(router)).toBe('/library?tag=sacd&q=miles')
    expect(tagRequests()).toEqual([['sacd', 'miles']])

    await click(wrapper, 'tag-chip-sacd')
    expect(field(wrapper).value).toBe('miles')
    expect(vi.mocked(getLibraryAlbums).mock.calls.at(-1)?.[2]).toMatchObject({ search: 'miles' })
  })

  it('keeps the text when another tag is chosen', async () => {
    const { wrapper, router } = await mountApp('/library?tag=sacd&q=miles')
    await openLibraryFilters(wrapper)

    await click(wrapper, 'tag-chip-qsound')

    expect(url(router)).toBe('/library?tag=qsound&q=miles')
    expect(field(wrapper).value).toBe('miles')
    expect(tagRequests()).toEqual([
      ['sacd', 'miles'],
      ['qsound', 'miles'],
    ])
    expect(tagTitles(wrapper)).toEqual(['Album in qsound'])
  })

  it('keeps the focus on the chip when a tag is chosen, switched and cleared', async () => {
    const { wrapper } = await mountApp()
    await openLibraryFilters(wrapper)

    const press = async (testId: string): Promise<string | null> => {
      const chip = wrapper.get<HTMLButtonElement>(byId(testId)).element
      chip.focus()
      await click(wrapper, testId)
      expect(wrapper.get(byId(testId)).element).toBe(chip)
      expect(document.activeElement).toBe(chip)
      return chip.getAttribute('aria-pressed')
    }

    expect(await press('tag-chip-sacd')).toBe('true')
    expect(await press('tag-chip-qsound')).toBe('true')
    expect(await press('tag-chip-qsound')).toBe('false')
  })

  it('shows the text of the entry that back leads to', async () => {
    const { wrapper, router } = await mountApp('/library?tag=sacd&q=miles')
    await type(wrapper, 'coltrane')
    await wrapper.get(byId('library-search-input')).trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(url(router)).toBe('/library?tag=sacd&q=coltrane')

    await back(router)

    expect(url(router)).toBe('/library?tag=sacd&q=miles')
    expect(field(wrapper).value).toBe('miles')
  })

  it.each([
    { target: 'source-tidal', shown: 'tidal-featured-section' },
    { target: 'browse-mode-artists', shown: 'artist-list' },
  ])('takes the tag out of the URL on $target', async ({ target, shown }) => {
    const { wrapper, router } = await mountApp('/library?tag=sacd')

    await click(wrapper, target)

    expect(url(router)).toBe('/library')
    expect(has(wrapper, shown)).toBe(true)
    expect(has(wrapper, 'tag-albums-grid')).toBe(false)
  })

  it('returns from an album to the same tag and text', async () => {
    const { wrapper, router } = await mountApp('/library?tag=sacd&q=miles')

    await click(wrapper, 'tag-album-card')
    expect(url(router)).toBe('/album/77')
    expect(has(wrapper, 'album-page')).toBe(true)

    await back(router)

    expect(url(router)).toBe('/library?tag=sacd&q=miles')
    expect(field(wrapper).value).toBe('miles')
    expect(tagTitles(wrapper)).toEqual(['Album in sacd'])
    expect(getLibraryAlbums).not.toHaveBeenCalled()
  })

  it('starts at the top when a tag is chosen and when it is removed', async () => {
    const { wrapper } = await mountApp()
    await openLibraryFilters(wrapper)
    const pane = wrapper.get(byId('library-view')).element

    pane.scrollTo(0, 300)
    expect(pane.scrollTop).toBe(300)
    await click(wrapper, 'tag-chip-sacd')
    expect(pane.scrollTop).toBe(0)

    pane.scrollTo(0, 300)
    expect(pane.scrollTop).toBe(300)
    await click(wrapper, 'tag-chip-sacd')
    expect(pane.scrollTop).toBe(0)
  })

  it('ignores a late answer for a tag already left', async () => {
    const late = createDeferred<TagResult>()
    vi.mocked(getTagAlbumsPage).mockReturnValueOnce(late.promise)
    const { wrapper } = await mountApp()
    await openLibraryFilters(wrapper)

    await click(wrapper, 'tag-chip-sacd')
    await click(wrapper, 'tag-chip-hdcd')
    late.resolve(tagPage('Too late'))
    await flushPromises()
    expect(tagTitles(wrapper)).toEqual(['Album in hdcd'])

    const later = createDeferred<TagResult>()
    vi.mocked(getTagAlbumsPage).mockReturnValueOnce(later.promise)
    await click(wrapper, 'tag-chip-sacd')
    await click(wrapper, 'tag-chip-sacd')
    later.resolve(tagPage('Too late'))
    await flushPromises()
    expect(tagTitles(wrapper)).toEqual([])
    expect(has(wrapper, 'album-grid')).toBe(true)
  })

  it('offers a retry after a failed tag request', async () => {
    vi.mocked(getTagAlbumsPage).mockResolvedValueOnce(
      err({ type: 'SERVER_ERROR', status: 503, message: 'down', code: 'DISCOGS_UNREACHABLE' }),
    )
    const { wrapper } = await mountApp('/library?tag=sacd')
    expect(has(wrapper, 'error-state')).toBe(true)

    await click(wrapper, 'tag-albums-retry')

    expect(tagTitles(wrapper)).toEqual(['Album in sacd'])
    expect(tagRequests()).toHaveLength(2)
  })
})
