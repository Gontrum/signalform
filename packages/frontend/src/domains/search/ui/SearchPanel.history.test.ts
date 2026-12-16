import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { err, ok } from '@signalform/shared'
import { fetchAutocomplete, fetchFullResults } from '@/platform/api/searchApi'
import { setupTestEnv } from '@/test-utils'
import { useSearchStore } from '../shell/useSearchStore'
import SearchPanel from './SearchPanel.vue'

vi.mock('@/platform/api/heroImageApi', () => ({
  getArtistHeroImage: vi.fn(async () => ok(null)),
}))
vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(async () => ok({ personalRadioEnabled: false })),
}))
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(),
  fetchFullResults: vi.fn(),
}))
vi.mock('@/platform/api/tagsApi', () => ({
  getTagAlbumsPage: vi.fn(async () => ok({ albums: [], hasMore: false, totalCandidates: 0 })),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(async (query: string) => [
    { name: query, count: 0, url: 'https://example.com' },
  ]),
  startGenreRadio: vi.fn(),
}))

const mockFetchFullResults = vi.mocked(fetchFullResults)
const mockFetchAutocomplete = vi.mocked(fetchAutocomplete)

type Answer = Awaited<ReturnType<typeof fetchFullResults>>

const answerFor = (query: string): Answer =>
  ok({
    tracks: [
      {
        id: query,
        title: `${query} song`,
        artist: 'Artist',
        album: 'Album',
        url: `file:///${query}.flac`,
        source: 'local',
      },
    ],
    albums: [],
    artists: [],
    tags: [],
    query,
    totalResults: 1,
  })

type Panel = { readonly wrapper: VueWrapper; readonly router: Router }

const mountPanel = async (path: string): Promise<Panel> => {
  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: stub },
      { path: '/album/:albumId', name: 'album-detail', component: stub },
    ],
  })
  await router.push(path)
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

const type = async (wrapper: VueWrapper, text: string): Promise<void> => {
  await wrapper.get('[data-testid="search-input"]').setValue(text)
}

const submit = async (wrapper: VueWrapper, text: string): Promise<void> => {
  await type(wrapper, text)
  await wrapper.get('[data-testid="search-input"]').trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

const goBack = async (router: Router): Promise<void> => {
  router.back()
  await flushPromises()
}

const fieldValue = (wrapper: VueWrapper): string =>
  wrapper.get<HTMLInputElement>('[data-testid="search-input"]').element.value

const shownTitles = (wrapper: VueWrapper): readonly string[] =>
  wrapper.findAll('[data-testid="track-row-title"]').map((title) => title.text())

const searchedTexts = (): readonly string[] => mockFetchFullResults.mock.calls.map(([text]) => text)

describe('SearchPanel — browser history', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    mockFetchFullResults.mockImplementation(async (query) => answerFor(query))
    mockFetchAutocomplete.mockResolvedValue(ok({ suggestions: [], query: '' }))
  })

  it('takes field, results and genre back and forward together', async () => {
    const { wrapper, router } = await mountPanel('/')
    await submit(wrapper, 'jazz')
    await submit(wrapper, 'miles')
    expect(shownTitles(wrapper)).toEqual(['miles song'])

    await goBack(router)
    expect(fieldValue(wrapper)).toBe('jazz')
    expect(shownTitles(wrapper)).toEqual(['jazz song'])
    expect(wrapper.get('[data-testid="genre-radio-from-search-button"]').text()).toBe(
      'Start "jazz" radio',
    )

    router.forward()
    await flushPromises()
    expect(fieldValue(wrapper)).toBe('miles')
    expect(shownTitles(wrapper)).toEqual(['miles song'])
    expect(searchedTexts()).toEqual(['jazz', 'miles', 'jazz', 'miles'])
  })

  it('restores an older search after the field was cleared', async () => {
    const { wrapper, router } = await mountPanel('/')
    await submit(wrapper, 'jazz')
    await submit(wrapper, 'miles')
    await wrapper.get('[data-testid="back-button"]').trigger('click')
    await flushPromises()
    expect(fieldValue(wrapper)).toBe('')

    await goBack(router)

    expect(fieldValue(wrapper)).toBe('jazz')
    expect(shownTitles(wrapper)).toEqual(['jazz song'])
  })

  it('reloads the same text that was cleared', async () => {
    const { wrapper, router } = await mountPanel('/?q=jazz&full=true')
    await router.push('/?q=jazz&tag=sacd&full=true')
    await flushPromises()
    await wrapper.get('[data-testid="back-button"]').trigger('click')
    await flushPromises()

    await goBack(router)

    expect(fieldValue(wrapper)).toBe('jazz')
    expect(shownTitles(wrapper)).toEqual(['jazz song'])
    expect(searchedTexts()).toEqual(['jazz', 'jazz'])
  })

  it('empties the field when going back to the home view', async () => {
    const { wrapper, router } = await mountPanel('/')
    await submit(wrapper, 'jazz')

    await goBack(router)

    expect(wrapper.find('[data-testid="search-home"]').exists()).toBe(true)
    expect(fieldValue(wrapper)).toBe('')
  })

  it.each([
    ['answers', answerFor('jazz'), ['jazz song']],
    ['fails', err({ type: 'SERVER_ERROR' as const, status: 503, message: 'boom' }), []],
  ])('searches once per Enter when the search %s', async (_, answer, titles) => {
    mockFetchFullResults.mockResolvedValue(answer)
    const { wrapper } = await mountPanel('/')

    await submit(wrapper, ' jazz ')

    expect(searchedTexts()).toEqual(['jazz'])
    expect(shownTitles(wrapper)).toEqual(titles)
    expect(fieldValue(wrapper)).toBe(' jazz ')
  })

  it('loads the results when going back removes the tag from the same text', async () => {
    const { wrapper, router } = await mountPanel('/?q=jazz&tag=sacd&full=true')
    expect(searchedTexts()).toEqual([])
    await router.replace('/?q=jazz&full=true')
    await router.push('/?q=jazz&tag=sacd&full=true')
    useSearchStore().clearFullResults()
    await flushPromises()
    mockFetchFullResults.mockClear()

    await goBack(router)

    expect(searchedTexts()).toEqual(['jazz'])
    expect(fieldValue(wrapper)).toBe('jazz')
    expect(shownTitles(wrapper)).toEqual(['jazz song'])
  })

  it('searches nothing when going back to a text with a tag', async () => {
    const { wrapper, router } = await mountPanel('/?q=jazz&tag=sacd&full=true')
    await submit(wrapper, 'miles')

    await goBack(router)

    expect(fieldValue(wrapper)).toBe('jazz')
    expect(searchedTexts()).toEqual([])
  })

  it('keeps text that is typed but not submitted', async () => {
    const { wrapper } = await mountPanel('/?q=jazz&full=true')

    await type(wrapper, 'miles')
    await flushPromises()

    expect(fieldValue(wrapper)).toBe('miles')
    expect(searchedTexts()).toEqual(['jazz'])
  })

  it('leaves field and results alone when the route goes to another page', async () => {
    const { wrapper, router } = await mountPanel('/?q=jazz&full=true')

    await router.push('/album/1?q=other&full=true')
    await flushPromises()

    expect(fieldValue(wrapper)).toBe('jazz')
    expect(searchedTexts()).toEqual(['jazz'])
  })

  it('closes the suggestions and sends no request for text left behind', async () => {
    vi.useFakeTimers()
    try {
      const { wrapper, router } = await mountPanel('/?q=jazz&full=true')
      await submit(wrapper, 'miles')
      await type(wrapper, 'mingus')
      expect(wrapper.find('[data-testid="autocomplete-dropdown"]').exists()).toBe(true)

      await goBack(router)
      await vi.advanceTimersByTimeAsync(1000)

      expect(fieldValue(wrapper)).toBe('jazz')
      expect(wrapper.find('[data-testid="autocomplete-dropdown"]').exists()).toBe(false)
      expect(mockFetchAutocomplete).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the restored results when the search left behind answers last', async () => {
    const slow = Promise.withResolvers<Answer>()
    const { wrapper, router } = await mountPanel('/?q=jazz&full=true')
    mockFetchFullResults.mockReturnValueOnce(slow.promise)
    await submit(wrapper, 'miles')

    await goBack(router)
    slow.resolve(answerFor('miles'))
    await flushPromises()

    expect(fieldValue(wrapper)).toBe('jazz')
    expect(shownTitles(wrapper)).toEqual(['jazz song'])
    expect(wrapper.find('[data-testid="full-results-loading"]').exists()).toBe(false)
  })
})
