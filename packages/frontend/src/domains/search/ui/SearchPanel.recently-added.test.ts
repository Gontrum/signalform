import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { Router } from 'vue-router'
import { err, ok } from '@signalform/shared'
import { getLibraryAlbums } from '@/platform/api/libraryApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import { useSearchStore } from '../shell/useSearchStore'
import SearchPanel from './SearchPanel.vue'

vi.mock('@/platform/api/libraryApi', () => ({ getLibraryAlbums: vi.fn() }))
vi.mock('@/platform/api/heroImageApi', () => ({
  getArtistHeroImage: vi.fn(async () => ok(null)),
}))
vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(async () => ok({ personalRadioEnabled: true, listenBrainzUsername: 'demo' })),
}))
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(async () =>
    ok({
      suggestions: [{ id: '1', type: 'artist' as const, artist: 'Miles Davis' }],
      query: 'miles',
    }),
  ),
  fetchFullResults: vi.fn(async () =>
    ok({ tracks: [], albums: [], artists: [], tags: [], query: '', totalResults: 0 }),
  ),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(async () => []),
  startGenreRadio: vi.fn(),
}))

type Answer = Awaited<ReturnType<typeof getLibraryAlbums>>

const mockGetLibraryAlbums = vi.mocked(getLibraryAlbums)

const SECTION = '[data-testid="recently-added"]'
const ALBUM = '[data-testid="recently-added-album"]'
const PLACEHOLDERS = '[data-testid="recently-added-placeholders"]'
const FIELD = '[data-testid="search-field"]'
const INPUT = '[data-testid="search-input"]'
const RADIO = '[data-testid="personal-radio-button"]'

const albums: Answer = ok({
  albums: [
    { id: '7', title: 'Zebra', artist: 'Nova Vale', releaseYear: null, coverArtUrl: '' },
    { id: '3', title: 'Anthem', artist: 'Kite Harbor', releaseYear: null, coverArtUrl: '' },
  ],
  hasMore: true,
})
const failure: Answer = err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' })

type Panel = { readonly wrapper: VueWrapper; readonly router: Router }

const mountPanel = async (path = '/'): Promise<Panel> => {
  const stub = { template: '<div />' }
  const router = await createTestRouter(
    [
      { path: '/', component: stub },
      { path: '/album/:albumId', name: 'album-detail', component: stub },
    ],
    path,
  )
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

const isBefore = (wrapper: VueWrapper, first: string, second: string): boolean =>
  (wrapper.get(first).element.compareDocumentPosition(wrapper.get(second).element) &
    Node.DOCUMENT_POSITION_FOLLOWING) !==
  0

enableAutoUnmount(afterEach)

describe('SearchPanel — recently added albums', () => {
  beforeEach(() => {
    setupTestEnv()
    mockGetLibraryAlbums.mockReset()
    mockGetLibraryAlbums.mockResolvedValue(albums)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the row between the field and the radio buttons', async () => {
    const { wrapper } = await mountPanel()

    expect(wrapper.findAll(ALBUM)).toHaveLength(2)
    expect(isBefore(wrapper, FIELD, SECTION)).toBe(true)
    expect(isBefore(wrapper, SECTION, RADIO)).toBe(true)
    expect(mockGetLibraryAlbums).toHaveBeenCalledTimes(1)
  })

  it('opens the album that was clicked', async () => {
    const { wrapper, router } = await mountPanel()

    await wrapper.findAll(ALBUM)[1]?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/album/3')
  })

  it('holds the place with placeholders until the first answer', async () => {
    const pending = Promise.withResolvers<Answer>()
    mockGetLibraryAlbums.mockReturnValue(pending.promise)
    const { wrapper } = await mountPanel()
    expect(wrapper.get(SECTION).find(PLACEHOLDERS).exists()).toBe(true)

    pending.resolve(albums)
    await flushPromises()
    expect(wrapper.find(PLACEHOLDERS).exists()).toBe(false)
    expect(wrapper.findAll(ALBUM)).toHaveLength(2)
  })

  it.each([
    ['the library is empty', ok({ albums: [], hasMore: false })],
    ['the first load fails', failure],
  ])('leaves out the whole section when %s', async (_, answer) => {
    mockGetLibraryAlbums.mockResolvedValue(answer)
    const { wrapper } = await mountPanel()

    expect(wrapper.find(SECTION).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Recently added')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get(INPUT).attributes('disabled')).toBeUndefined()
    expect(wrapper.get(RADIO).attributes('disabled')).toBeUndefined()
  })

  it('shows the kept albums at once on return and refreshes behind them', async () => {
    const first = await mountPanel()
    first.wrapper.unmount()
    mockGetLibraryAlbums.mockReturnValue(Promise.withResolvers<Answer>().promise)

    const { wrapper } = await mountPanel()

    expect(wrapper.findAll(ALBUM)).toHaveLength(2)
    expect(wrapper.find(PLACEHOLDERS).exists()).toBe(false)
    expect(mockGetLibraryAlbums).toHaveBeenCalledTimes(2)
  })

  it('asks for nothing on a results link until the search is cleared', async () => {
    const { wrapper } = await mountPanel('/?q=miles&full=true')
    expect(wrapper.find(SECTION).exists()).toBe(false)
    expect(mockGetLibraryAlbums).not.toHaveBeenCalled()

    await wrapper.get('[data-testid="back-button"]').trigger('click')
    await flushPromises()

    expect(wrapper.findAll(ALBUM)).toHaveLength(2)
    expect(mockGetLibraryAlbums).toHaveBeenCalledTimes(1)
  })

  it('asks for nothing when the results are left for an album', async () => {
    const { wrapper, router } = await mountPanel('/?q=miles&full=true')

    await router.push('/album/3')
    await flushPromises()

    expect(wrapper.find(SECTION).exists()).toBe(false)
    expect(mockGetLibraryAlbums).not.toHaveBeenCalled()
  })

  it('keeps the same row mounted while suggestions are open', async () => {
    const { wrapper } = await mountPanel()
    const section = wrapper.get(SECTION).element
    vi.useFakeTimers()

    await wrapper.get(INPUT).setValue('miles')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    expect(wrapper.find('[data-testid="suggestion-item-0"]').exists()).toBe(true)
    expect(wrapper.get(SECTION).element).toBe(section)
    expect(mockGetLibraryAlbums).toHaveBeenCalledTimes(1)
  })

  it('returns with an empty field and no suggestions after an album opened beside them', async () => {
    const { wrapper, router } = await mountPanel()
    vi.useFakeTimers()
    await wrapper.get(INPUT).setValue('miles')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.find('[data-testid="suggestion-item-0"]').exists()).toBe(true)

    await wrapper.findAll(ALBUM)[1]?.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/album/3')
    expect(useSearchStore().autocompleteSuggestions).toEqual([])
    wrapper.unmount()

    const returned = await mountPanel()
    expect(returned.wrapper.find('[data-testid="suggestion-item-0"]').exists()).toBe(false)
    expect(returned.wrapper.get<HTMLInputElement>(INPUT).element.value).toBe('')
  })

  it('keeps focused content clear of the pinned field', async () => {
    const { wrapper } = await mountPanel()

    expect(wrapper.get('[data-testid="search-home"]').classes()).toContain('scroll-pt-18')
  })
})
