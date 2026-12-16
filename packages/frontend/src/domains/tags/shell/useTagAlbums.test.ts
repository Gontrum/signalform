import { describe, it, expect, beforeEach, vi, type MockInstance } from 'vitest'
import { defineComponent, h } from 'vue'
import type { VNode } from 'vue'
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { RouterView, type Router } from 'vue-router'
import { ok, err } from '@signalform/shared'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import type { TagAlbum, TagAlbumsPage, TagsApiError } from '@/platform/api/tagsApi'
import TagAlbumGrid from '../ui/TagAlbumGrid.vue'
import { useTagAlbums } from './useTagAlbums'

const { mockGetTagAlbumsPage, mockResolveAlbum } = vi.hoisted(() => ({
  mockGetTagAlbumsPage: vi.fn(),
  mockResolveAlbum: vi.fn(),
}))

vi.mock('@/platform/api/tagsApi', () => ({
  getTagAlbumsPage: mockGetTagAlbumsPage,
}))

vi.mock('@/platform/api/tidalAlbumsApi', () => ({
  resolveAlbum: mockResolveAlbum,
}))

const TagAlbumsHarness = defineComponent({
  name: 'TagAlbumsHarness',
  setup() {
    const {
      status,
      errorKind,
      albums,
      hasMore,
      isLoadingMore,
      resolvingKey,
      loadMore,
      retry,
      handleAlbumClick,
    } = useTagAlbums()

    return (): VNode =>
      h(TagAlbumGrid, {
        status: status.value,
        errorKind: errorKind.value,
        albums: albums.value,
        hasMore: hasMore.value,
        isLoadingMore: isLoadingMore.value,
        resolvingKey: resolvingKey.value,
        onLoadMore: () => void loadMore(),
        onRetry: () => void retry(),
        onAlbumClick: (album: TagAlbum, key: string) => void handleAlbumClick(album, key),
      })
  },
})

const localAlbum: TagAlbum = {
  artist: 'Madonna',
  title: 'The Immaculate Collection',
  year: 1990,
  coverArtUrl: '/api/playback/cover?src=madonna',
  source: 'local',
  albumId: '883',
}

const tidalAlbum: TagAlbum = {
  artist: 'Sting',
  title: 'The Soul Cages',
  year: 1991,
  coverArtUrl: '/api/playback/cover?src=sting',
  source: 'tidal',
}

const page = (overrides: Partial<TagAlbumsPage> = {}): TagAlbumsPage => ({
  albums: [localAlbum, tidalAlbum],
  hasMore: false,
  totalCandidates: 2,
  ...overrides,
})

const discogsError: TagsApiError = {
  type: 'SERVER_ERROR',
  status: 503,
  message: 'Discogs unreachable',
  code: 'DISCOGS_UNREACHABLE',
}

type MountedHarness = {
  readonly wrapper: VueWrapper
  readonly router: Router
  readonly pushSpy: MockInstance<Router['push']>
}

const mountHarness = async (initialPath = '/library?tag=qsound'): Promise<MountedHarness> => {
  setupTestEnv()
  const router = await createTestRouter(
    [
      { path: '/library', name: 'library', component: TagAlbumsHarness },
      { path: '/album/:albumId', name: 'album-detail', component: { template: '<div />' } },
    ],
    initialPath,
  )
  const pushSpy = vi.spyOn(router, 'push')
  const wrapper = mount(TagAlbumsHarness, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router, pushSpy }
}

const firstCard = (wrapper: VueWrapper): Omit<DOMWrapper<Element>, 'exists'> =>
  wrapper.get('[data-testid="tag-album-card"]')

const albumTitles = (wrapper: VueWrapper): readonly string[] =>
  wrapper.findAll('[data-testid="tag-album-title"]').map((el) => el.text())

const clickRetry = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="tag-albums-retry"]').trigger('click')
  await flushPromises()
}

const deferred = <T>(): {
  readonly promise: Promise<T>
  readonly resolve: (value: T) => void
} => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('useTagAlbums', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockResolveAlbum.mockResolvedValue(ok({ albumId: null }))
  })

  it('requests the first page for the vocabulary tag, with no text', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page()))

    const { wrapper } = await mountHarness('/library?tag=qsound')

    expect(mockGetTagAlbumsPage).toHaveBeenCalledWith('qsound', '', 0, 12)
    expect(wrapper.findAll('[data-testid="tag-album-title"]').map((el) => el.text())).toEqual([
      'The Immaculate Collection',
      'The Soul Cages',
    ])
  })

  it('passes the free text alongside the tag', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page()))

    await mountHarness('/library?tag=sacd&q=miles%20davis')

    expect(mockGetTagAlbumsPage).toHaveBeenCalledWith('sacd', 'miles davis', 0, 12)
  })

  it('makes no request for an unknown tag and reports an empty success', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page()))

    const { wrapper } = await mountHarness('/library?tag=not-a-vocabulary-entry')

    expect(mockGetTagAlbumsPage).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false)
  })

  it('makes no request when the tag coordinate is absent', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page()))

    const { wrapper } = await mountHarness('/library?q=qsound')

    expect(mockGetTagAlbumsPage).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(true)
  })

  it('reloads when only the text changes while the tag stays put', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page()))

    const { router } = await mountHarness('/library?tag=sacd')
    expect(mockGetTagAlbumsPage).toHaveBeenCalledTimes(1)

    await router.push('/library?tag=sacd&q=coltrane')
    await flushPromises()

    expect(mockGetTagAlbumsPage).toHaveBeenCalledTimes(2)
    expect(mockGetTagAlbumsPage).toHaveBeenLastCalledWith('sacd', 'coltrane', 0, 12)
  })

  it('reloads when only the tag changes while the text stays put', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page()))

    const { router } = await mountHarness('/library?tag=sacd&q=coltrane')

    await router.push('/library?tag=hdcd&q=coltrane')
    await flushPromises()

    expect(mockGetTagAlbumsPage).toHaveBeenLastCalledWith('hdcd', 'coltrane', 0, 12)
  })

  it('pages over candidates, not over the albums that survived the filter', async () => {
    mockGetTagAlbumsPage.mockResolvedValueOnce(
      ok(page({ albums: [{ ...tidalAlbum, title: 'First' }], hasMore: true, totalCandidates: 75 })),
    )
    mockGetTagAlbumsPage.mockResolvedValueOnce(
      ok(page({ albums: [{ ...localAlbum, title: 'Second' }], hasMore: false })),
    )

    const { wrapper } = await mountHarness('/library?tag=qsound&q=blue')

    await wrapper.get('[data-testid="tag-albums-load-more"]').trigger('click')
    await flushPromises()

    expect(mockGetTagAlbumsPage).toHaveBeenNthCalledWith(2, 'qsound', 'blue', 12, 12)
    expect(wrapper.findAll('[data-testid="tag-album-title"]').map((el) => el.text())).toEqual([
      'First',
      'Second',
    ])
    expect(wrapper.find('[data-testid="tag-albums-load-more"]').exists()).toBe(false)
  })

  it('keeps the load-more button while hasMore holds, even when a page adds no album', async () => {
    mockGetTagAlbumsPage.mockResolvedValueOnce(
      ok(page({ albums: [tidalAlbum], hasMore: true, totalCandidates: 75 })),
    )
    mockGetTagAlbumsPage.mockResolvedValueOnce(
      ok(page({ albums: [], hasMore: true, totalCandidates: 75 })),
    )

    const { wrapper } = await mountHarness()
    await wrapper.get('[data-testid="tag-albums-load-more"]').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[data-testid="tag-album-item"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="tag-albums-load-more"]').exists()).toBe(true)
  })

  it('surfaces an unreachable Discogs as its own error kind', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(err(discogsError))

    const { wrapper } = await mountHarness()

    expect(wrapper.find('[data-testid="error-state"] p').text()).toBe(
      'Discogs is unreachable — please try again.',
    )
    expect(wrapper.find('[data-testid="tag-albums-grid"]').exists()).toBe(false)
  })

  it('navigates straight to the album detail page for a local album', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page({ albums: [localAlbum] })))

    const { wrapper, pushSpy } = await mountHarness()
    await firstCard(wrapper).trigger('click')
    await flushPromises()

    expect(mockResolveAlbum).not.toHaveBeenCalled()
    expect(pushSpy).toHaveBeenCalledWith({ name: 'album-detail', params: { albumId: '883' } })
  })

  it('resolves a Tidal candidate against LMS before navigating', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page({ albums: [tidalAlbum] })))
    mockResolveAlbum.mockResolvedValue(ok({ albumId: '7_Sting.2.0.1.50' }))

    const { wrapper, pushSpy } = await mountHarness()
    await firstCard(wrapper).trigger('click')
    await flushPromises()

    expect(mockResolveAlbum).toHaveBeenCalledWith('The Soul Cages', 'Sting')
    expect(pushSpy).toHaveBeenCalledWith({
      name: 'album-detail',
      params: { albumId: '7_Sting.2.0.1.50' },
      state: {
        tidalTitle: 'The Soul Cages',
        tidalArtist: 'Sting',
        tidalCoverArtUrl: '/api/playback/cover?src=sting',
      },
    })
  })

  it('stays on the intact list when the candidate cannot be resolved', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page()))
    mockResolveAlbum.mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 503, message: 'LMS is down' }),
    )

    const { wrapper, pushSpy } = await mountHarness()
    await wrapper.findAll('[data-testid="tag-album-card"]')[1]?.trigger('click')
    await flushPromises()

    expect(pushSpy).not.toHaveBeenCalled()
    expect(wrapper.findAll('[data-testid="tag-album-item"]')).toHaveLength(2)
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false)
  })

  it('marks the clicked card as busy and swallows further clicks while resolving', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page({ albums: [tidalAlbum] })))
    const pendingResolve = deferred<unknown>()
    mockResolveAlbum.mockReturnValue(pendingResolve.promise)

    const { wrapper } = await mountHarness()
    await firstCard(wrapper).trigger('click')
    await flushPromises()

    expect(firstCard(wrapper).attributes('aria-busy')).toBe('true')
    expect(firstCard(wrapper).attributes('disabled')).toBeDefined()

    await firstCard(wrapper).trigger('click')
    expect(mockResolveAlbum).toHaveBeenCalledTimes(1)

    pendingResolve.resolve(ok({ albumId: null }))
    await flushPromises()

    expect(firstCard(wrapper).attributes('aria-busy')).toBe('false')
    expect(firstCard(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('does not open a Tidal album that resolves after its tag was left', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page({ albums: [tidalAlbum] })))
    const pendingResolve = deferred<unknown>()
    mockResolveAlbum.mockReturnValue(pendingResolve.promise)
    const { wrapper, router } = await mountHarness('/library?tag=sacd')
    await firstCard(wrapper).trigger('click')

    await router.push('/library?tag=hdcd')
    await flushPromises()
    pendingResolve.resolve(ok({ albumId: '7_Sting.2.0.1.50' }))
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/library?tag=hdcd')
    expect(firstCard(wrapper).attributes('aria-busy')).toBe('false')
  })

  it('does not open a Tidal album that resolves after the screen was left', async () => {
    mockGetTagAlbumsPage.mockResolvedValue(ok(page({ albums: [tidalAlbum] })))
    const pendingResolve = deferred<unknown>()
    mockResolveAlbum.mockReturnValue(pendingResolve.promise)
    setupTestEnv()
    const router = await createTestRouter(
      [
        { path: '/library', name: 'library', component: TagAlbumsHarness },
        { path: '/queue', name: 'queue', component: { template: '<div />' } },
        { path: '/album/:albumId', name: 'album-detail', component: { template: '<div />' } },
      ],
      '/library?tag=sacd',
    )
    const wrapper = mount(RouterView, { global: { plugins: [router] } })
    await flushPromises()
    await firstCard(wrapper).trigger('click')
    expect(mockResolveAlbum).toHaveBeenCalledTimes(1)

    await router.push('/queue')
    await flushPromises()
    expect(wrapper.findComponent(TagAlbumsHarness).exists()).toBe(false)
    const pushSpy = vi.spyOn(router, 'push')
    pendingResolve.resolve(ok({ albumId: '7_Sting.2.0.1.50' }))
    await flushPromises()

    expect(pushSpy).not.toHaveBeenCalled()
    expect(router.currentRoute.value.fullPath).toBe('/queue')
  })

  describe('retry', () => {
    it('requests the same tag and text from the start and shows the albums', async () => {
      mockGetTagAlbumsPage
        .mockResolvedValueOnce(err(discogsError))
        .mockResolvedValueOnce(ok(page()))

      const { wrapper } = await mountHarness('/library?tag=sacd&q=coltrane')
      await clickRetry(wrapper)

      expect(mockGetTagAlbumsPage.mock.calls).toEqual([
        ['sacd', 'coltrane', 0, 12],
        ['sacd', 'coltrane', 0, 12],
      ])
      expect(albumTitles(wrapper)).toEqual(['The Immaculate Collection', 'The Soul Cages'])
      expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false)
    })

    it('shows the error kind of the second failure', async () => {
      mockGetTagAlbumsPage
        .mockResolvedValueOnce(err(discogsError))
        .mockResolvedValueOnce(err({ ...discogsError, code: 'DISCOGS_NOT_CONFIGURED' }))

      const { wrapper } = await mountHarness()
      await clickRetry(wrapper)

      expect(wrapper.get('[data-testid="error-state"] p').text()).toBe(
        'Add a Discogs token in Settings to load albums.',
      )
    })

    it('shows loading while the retry is in flight', async () => {
      const pending = deferred<unknown>()
      mockGetTagAlbumsPage
        .mockResolvedValueOnce(err(discogsError))
        .mockReturnValueOnce(pending.promise)

      const { wrapper } = await mountHarness()
      await clickRetry(wrapper)

      expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false)

      pending.resolve(ok(page()))
      await flushPromises()

      expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(false)
      expect(albumTitles(wrapper)).toEqual(['The Immaculate Collection', 'The Soul Cages'])
    })

    it('sends one request for two quick retries', async () => {
      const pending = deferred<unknown>()
      mockGetTagAlbumsPage.mockResolvedValueOnce(err(discogsError)).mockReturnValue(pending.promise)

      const { wrapper } = await mountHarness()
      const button = wrapper.get('[data-testid="tag-albums-retry"]')
      await Promise.all([button.trigger('click'), button.trigger('click')])
      await flushPromises()

      expect(mockGetTagAlbumsPage).toHaveBeenCalledTimes(2)

      pending.resolve(ok(page()))
      await flushPromises()

      expect(albumTitles(wrapper)).toEqual(['The Immaculate Collection', 'The Soul Cages'])
    })

    it('continues paging from the second page after a successful retry', async () => {
      mockGetTagAlbumsPage
        .mockResolvedValueOnce(ok(page({ hasMore: true })))
        .mockResolvedValueOnce(ok(page({ hasMore: true })))
        .mockResolvedValueOnce(err(discogsError))
        .mockResolvedValueOnce(ok(page({ albums: [tidalAlbum], hasMore: true })))
        .mockResolvedValueOnce(ok(page({ albums: [localAlbum] })))

      const { wrapper, router } = await mountHarness('/library?tag=sacd')
      await wrapper.get('[data-testid="tag-albums-load-more"]').trigger('click')
      await flushPromises()
      await router.push('/library?tag=hdcd')
      await flushPromises()
      await clickRetry(wrapper)
      await wrapper.get('[data-testid="tag-albums-load-more"]').trigger('click')
      await flushPromises()

      expect(mockGetTagAlbumsPage.mock.calls).toEqual([
        ['sacd', '', 0, 12],
        ['sacd', '', 12, 12],
        ['hdcd', '', 0, 12],
        ['hdcd', '', 0, 12],
        ['hdcd', '', 12, 12],
      ])
      expect(albumTitles(wrapper)).toEqual(['The Soul Cages', 'The Immaculate Collection'])
    })

    it('drops a retry response that arrives after the tag changed', async () => {
      const pending = deferred<unknown>()
      mockGetTagAlbumsPage
        .mockResolvedValueOnce(err(discogsError))
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValueOnce(ok(page({ albums: [localAlbum] })))

      const { wrapper, router } = await mountHarness('/library?tag=sacd')
      await clickRetry(wrapper)
      await router.push('/library?tag=hdcd')
      await flushPromises()

      pending.resolve(ok(page({ albums: [tidalAlbum], hasMore: true })))
      await flushPromises()

      expect(albumTitles(wrapper)).toEqual(['The Immaculate Collection'])
      expect(wrapper.find('[data-testid="tag-albums-load-more"]').exists()).toBe(false)
    })
  })
})
