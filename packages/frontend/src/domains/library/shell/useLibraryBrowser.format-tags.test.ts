import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { VNode } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { Router } from 'vue-router'
import type { Result } from '@signalform/shared'
import type {
  LibraryAlbum,
  LibraryAlbumsResponse,
  LibraryApiError,
} from '@/platform/api/libraryApi'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(),
  getLibraryArtists: vi.fn(),
  getLibraryGenres: vi.fn(),
  getRescanStatus: vi.fn(),
  triggerLibraryRescan: vi.fn(),
}))
vi.mock('@/platform/api/playbackApi', () => ({ playAlbum: vi.fn() }))
vi.mock('@/platform/api/queueApi', () => ({ addAlbumToQueue: vi.fn() }))
vi.mock('@/platform/api/tidalAlbumsApi', () => ({
  getTidalAlbums: vi.fn(),
  getTidalFeaturedAlbums: vi.fn(),
}))

import { useLibraryBrowser } from './useLibraryBrowser'
import {
  getLibraryAlbums,
  getLibraryArtists,
  getLibraryGenres,
  getRescanStatus,
  triggerLibraryRescan,
} from '@/platform/api/libraryApi'
import { getTidalAlbums, getTidalFeaturedAlbums } from '@/platform/api/tidalAlbumsApi'

enableAutoUnmount(afterEach)

const PAST_DEBOUNCE_MS = 400

const album = (id: string, title: string): LibraryAlbum => ({
  id,
  title,
  artist: `Artist ${id}`,
  releaseYear: 1999,
  coverArtUrl: `/cover/${id}.jpg`,
})

const albumPage = (title: string): Result<LibraryAlbumsResponse, LibraryApiError> => ({
  ok: true,
  value: { albums: [album(title, title)], hasMore: true },
})

type Browser = ReturnType<typeof useLibraryBrowser>

const mountBrowser = async (
  path: string,
): Promise<{ readonly browser: Browser; readonly router: Router }> => {
  let browser: Browser | undefined
  const Harness = defineComponent({
    setup(): () => VNode {
      browser = useLibraryBrowser((key) => key)
      return () => h('div')
    },
  })
  const router = await createTestRouter(
    [
      { path: '/library', name: 'library', component: Harness },
      { path: '/album/:albumId', name: 'album-detail', component: { template: '<div />' } },
    ],
    path,
  )
  mount(Harness, { global: { plugins: [router] } })
  await flushPromises()
  return { browser: browser!, router }
}

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(PAST_DEBOUNCE_MS)
  await flushPromises()
}

const url = (router: Router): string => router.currentRoute.value.fullPath
const albumRequests = (): number => vi.mocked(getLibraryAlbums).mock.calls.length
const lastAlbumQuery = (): unknown => vi.mocked(getLibraryAlbums).mock.calls.at(-1)?.[2]

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  localStorage.clear()
  setupTestEnv()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.mocked(getLibraryAlbums).mockResolvedValue(albumPage('Kid A'))
  vi.mocked(getLibraryArtists).mockResolvedValue({
    ok: true,
    value: { artists: [{ id: '9', name: 'Kraftwerk' }], hasMore: false },
  })
  vi.mocked(getLibraryGenres).mockResolvedValue({ ok: true, value: [] })
  vi.mocked(getTidalAlbums).mockResolvedValue({ ok: true, value: { albums: [], totalCount: 0 } })
  vi.mocked(getTidalFeaturedAlbums).mockResolvedValue({
    ok: true,
    value: { albums: [], totalCount: 0 },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useLibraryBrowser — a format tag in the URL', () => {
  it('asks for no local albums on a direct link and takes the text from it', async () => {
    const { browser } = await mountBrowser('/library?tag=sacd&q=miles')

    expect(albumRequests()).toBe(0)
    expect(getLibraryGenres).toHaveBeenCalledTimes(1)
    expect(browser.activeTagId.value).toBe('sacd')
    expect(browser.showsTagBrowser.value).toBe(true)
    expect(browser.searchQuery.value).toBe('miles')
  })

  it.each(['/library?tag=vinyl', '/library?tag=vinyl&q=miles', '/library?q=miles'])(
    'shows the unfiltered library for %s',
    async (path) => {
      const { browser } = await mountBrowser(path)

      expect(browser.showsTagBrowser.value).toBe(false)
      expect(browser.searchQuery.value).toBe('')
      expect(albumRequests()).toBe(1)
      expect(lastAlbumQuery()).toEqual({
        sort: 'artist-az',
        decade: 'all',
        genreId: undefined,
        search: undefined,
      })
    },
  )

  it('drops the pending search when a tag is chosen and carries its text over', async () => {
    const { browser, router } = await mountBrowser('/library')

    browser.setSearchQuery(' miles ')
    browser.selectTag('sacd')
    await settle()

    expect(url(router)).toBe('/library?tag=sacd&q=miles')
    expect(albumRequests()).toBe(1)
  })

  it('searches the library once with the kept text after the tag is toggled off', async () => {
    const { browser, router } = await mountBrowser('/library?tag=sacd&q=miles')

    browser.setSearchQuery('miles davis')
    browser.selectTag(undefined)
    await settle()

    expect(url(router)).toBe('/library')
    expect(browser.searchQuery.value).toBe('miles davis')
    expect(albumRequests()).toBe(1)
    expect(lastAlbumQuery()).toMatchObject({ search: 'miles davis' })
  })

  it('changes the URL on submit only, and not twice for the same text', async () => {
    const { browser, router } = await mountBrowser('/library?tag=sacd')
    const entries = window.history.length

    browser.setSearchQuery('miles')
    await settle()
    expect(url(router)).toBe('/library?tag=sacd')

    browser.submitSearch()
    await settle()
    browser.submitSearch()
    await settle()

    expect(url(router)).toBe('/library?tag=sacd&q=miles')
    expect(window.history.length).toBe(entries + 1)
    expect(albumRequests()).toBe(0)
  })

  it('applies an emptied field at once, in place of the current history entry', async () => {
    const { browser, router } = await mountBrowser('/library?tag=sacd&q=miles')
    const push = vi.spyOn(router, 'push')

    browser.setSearchQuery('')
    await flushPromises()

    expect(url(router)).toBe('/library?tag=sacd')
    expect(push).not.toHaveBeenCalled()
    expect(albumRequests()).toBe(0)
  })

  it('leaves the URL alone when text is submitted without a tag', async () => {
    const { browser, router } = await mountBrowser('/library')

    browser.setSearchQuery('miles')
    browser.submitSearch()
    await settle()

    expect(url(router)).toBe('/library')
    expect(albumRequests()).toBe(2)
    expect(lastAlbumQuery()).toMatchObject({ search: 'miles' })
  })

  it('resets tag and text but neither sort, decade nor genre', async () => {
    sessionStorage.setItem('library-sort-by', 'title-az')
    sessionStorage.setItem('library-decade-filter', '1990s')
    sessionStorage.setItem('library-genre-filter', '42')
    const { browser, router } = await mountBrowser('/library?tag=sacd&q=miles')

    browser.clearAllFilters()
    await settle()

    expect(url(router)).toBe('/library')
    expect(albumRequests()).toBe(1)
    expect(lastAlbumQuery()).toEqual({
      sort: 'title-az',
      decade: '1990s',
      genreId: 42,
      search: undefined,
    })
    expect(sessionStorage.getItem('library-sort-by')).toBe('title-az')
    expect(sessionStorage.getItem('library-decade-filter')).toBe('1990s')
    expect(sessionStorage.getItem('library-genre-filter')).toBe('42')
  })

  it('takes the tag out of the URL for Tidal without a new history entry', async () => {
    const { browser, router } = await mountBrowser('/library?tag=sacd&q=miles')
    const push = vi.spyOn(router, 'push')

    browser.setSource('tidal')
    await settle()

    expect(url(router)).toBe('/library')
    expect(push).not.toHaveBeenCalled()
    expect(browser.activeSource.value).toBe('tidal')
    expect(getTidalAlbums).toHaveBeenCalledTimes(1)

    browser.setSource('local')
    await settle()
    expect(browser.currentStatus.value).toBe('success')
    expect(albumRequests()).toBe(1)
  })

  it('takes the tag out of the URL for the artists and asks for them once', async () => {
    const { browser, router } = await mountBrowser('/library?tag=sacd&q=kraft')
    const push = vi.spyOn(router, 'push')

    browser.setBrowseMode('artists')
    await settle()

    expect(url(router)).toBe('/library')
    expect(push).not.toHaveBeenCalled()
    expect(browser.showsArtistBrowser.value).toBe(true)
    expect(getLibraryArtists).toHaveBeenCalledTimes(1)
    expect(vi.mocked(getLibraryArtists).mock.calls[0]?.[2]).toEqual({ search: 'kraft' })
    expect(albumRequests()).toBe(0)
  })

  it.each([
    { name: 'Tidal', leave: (browser: Browser): void => browser.setSource('tidal') },
    { name: 'the artists', leave: (browser: Browser): void => browser.setBrowseMode('artists') },
  ])('returns from $name to the albums when the history brings a tag back', async ({ leave }) => {
    const { browser, router } = await mountBrowser('/library')
    leave(browser)
    await settle()
    expect(browser.showsTagBrowser.value).toBe(false)

    await router.push('/library?tag=hdcd&q=miles')
    await settle()

    expect(browser.activeSource.value).toBe('local')
    expect(browser.browseMode.value).toBe('albums')
    expect(browser.showsTagBrowser.value).toBe(true)
    expect(browser.searchQuery.value).toBe('miles')
  })

  it('empties the field when the URL loses the tag without a chip', async () => {
    const { browser, router } = await mountBrowser('/library?tag=sacd&q=miles')

    await router.push('/library')
    await settle()

    expect(browser.searchQuery.value).toBe('')
    expect(albumRequests()).toBe(1)
    expect(lastAlbumQuery()).toMatchObject({ search: undefined })
  })

  it('does not reload the library when an album is pushed over the tag list', async () => {
    const { router } = await mountBrowser('/library?tag=sacd&q=miles')

    await router.push('/album/7')
    await settle()

    expect(albumRequests()).toBe(0)
  })

  it('ignores the album answer from before the tag', async () => {
    const early = createDeferred<Result<LibraryAlbumsResponse, LibraryApiError>>()
    vi.mocked(getLibraryAlbums).mockReturnValueOnce(early.promise)
    const { browser } = await mountBrowser('/library')

    browser.selectTag('sacd')
    await settle()
    browser.selectTag(undefined)
    await settle()
    early.resolve(albumPage('Outdated'))
    await settle()

    expect(browser.albums.value.map(({ title }) => title)).toEqual(['Kid A'])
    expect(albumRequests()).toBe(2)
  })

  it('leaves the albums alone when a rescan ends behind the tag list', async () => {
    vi.mocked(triggerLibraryRescan).mockResolvedValue({ ok: true, value: undefined })
    vi.mocked(getRescanStatus).mockResolvedValue({
      ok: true,
      value: { scanning: false, step: '', info: '', totalTime: '' },
    })
    const { browser } = await mountBrowser('/library?tag=sacd')

    await browser.handleRescan()
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()

    expect(getLibraryGenres).toHaveBeenCalledTimes(2)
    expect(albumRequests()).toBe(0)
  })

  it('hides load-more and both notices while their values stay', async () => {
    sessionStorage.setItem('library-decade-filter', '1990s')
    const { browser } = await mountBrowser('/library')
    expect(browser.showsLoadMore.value).toBe(true)
    expect(browser.showsDecadeScopeNotice.value).toBe(true)

    browser.selectTag('sacd')
    await settle()

    expect(browser.showsLoadMore.value).toBe(false)
    expect(browser.showsDecadeScopeNotice.value).toBe(false)
    expect(browser.decadeFilter.value).toBe('1990s')
  })

  it('hides the recently-added notice', async () => {
    sessionStorage.setItem('library-sort-by', 'recently-added')
    vi.mocked(getLibraryAlbums).mockResolvedValue({
      ok: true,
      value: {
        albums: Array.from({ length: 1000 }, (_, index) => album(String(index), 'Kid A')),
        hasMore: false,
      },
    })
    const { browser } = await mountBrowser('/library')
    expect(browser.showsRecentlyAddedCapNotice.value).toBe(true)

    browser.selectTag('sacd')
    await settle()

    expect(browser.showsRecentlyAddedCapNotice.value).toBe(false)
  })
})
