import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () => ok({ albums: [], hasMore: false })),
}))
vi.mock('@/platform/api/heroImageApi', () => ({
  getArtistHeroImage: vi.fn(async () => ok(null)),
}))
vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(async () => ok({ personalRadioEnabled: false })),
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

const HOME = '[data-testid="search-home"]'
const RESULTS = '[data-testid="full-results-list"]'
const FIELD = '[data-testid="search-field"]'
const INPUT = '[data-testid="search-input"]'
const SUGGESTION = '[data-testid="suggestion-item-0"]'
const STICKY = ['sticky', 'top-0', 'z-raised']

const MODES = [
  { mode: 'home', path: '/', pane: HOME },
  { mode: 'results', path: '/?q=miles&full=true', pane: RESULTS },
] as const

const mountPanel = async (path: string): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], path)
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const openSuggestions = async (wrapper: VueWrapper): Promise<void> => {
  vi.useFakeTimers()
  await wrapper.get(INPUT).setValue('miles')
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
  expect(wrapper.find(SUGGESTION).exists()).toBe(true)
}

enableAutoUnmount(afterEach)

describe('SearchPanel — home layout', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each(MODES)('pins an opaque field to the top in $mode mode', async ({ path, pane }) => {
    const wrapper = await mountPanel(path)

    expect(wrapper.get(`${pane} > div`).element.firstElementChild).toBe(wrapper.get(FIELD).element)
    expect(wrapper.get(FIELD).classes().toSorted()).toEqual(
      [...STICKY, 'bg-surface', 'mb-2', 'py-2'].toSorted(),
    )
  })

  it('lets the field scroll with the suggestions on home and pins it again after them', async () => {
    const wrapper = await mountPanel('/')
    wrapper.get(HOME).element.scrollTo(0, 120)

    await openSuggestions(wrapper)

    expect(wrapper.get(FIELD).classes()).toEqual(['mb-2', 'bg-surface', 'py-2'])
    expect(wrapper.get(HOME).element.scrollTop).toBe(0)

    wrapper.get(HOME).element.scrollTo(0, 90)
    await wrapper.get(INPUT).trigger('keydown', { key: 'Escape' })

    expect(wrapper.find(SUGGESTION).exists()).toBe(false)
    expect(wrapper.get(FIELD).classes()).toEqual(expect.arrayContaining(STICKY))
    expect(wrapper.get(HOME).element.scrollTop).toBe(0)
  })

  it('drops the scroll padding while suggestions are open on home', async () => {
    const PADDING = ['scroll-pt-18', 'has-[.sticky:focus-within]:scroll-pt-0']
    const wrapper = await mountPanel('/')
    expect(wrapper.get(HOME).classes()).toEqual(expect.arrayContaining(PADDING))

    await openSuggestions(wrapper)
    expect(
      wrapper
        .get(HOME)
        .classes()
        .filter((name) => name.includes('scroll-pt')),
    ).toEqual([])

    await wrapper.get(INPUT).trigger('keydown', { key: 'Escape' })
    expect(wrapper.get(HOME).classes()).toEqual(expect.arrayContaining(PADDING))
  })

  it('keeps the field and the scroll position when suggestions open over results', async () => {
    const wrapper = await mountPanel('/?q=miles&full=true')
    wrapper.get(RESULTS).element.scrollTo(0, 120)

    await openSuggestions(wrapper)

    expect(wrapper.get(FIELD).classes()).toEqual(expect.arrayContaining(STICKY))
    expect(wrapper.get(RESULTS).element.scrollTop).toBe(120)
  })

  it('keeps the field pinned under the minimum-length hint', async () => {
    const wrapper = await mountPanel('/')
    vi.useFakeTimers()

    await wrapper.get(INPUT).setValue('m')
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.get(FIELD).find('[data-testid="min-length-hint"]').exists()).toBe(true)
    expect(wrapper.get(FIELD).classes()).toEqual(expect.arrayContaining(STICKY))
  })
})
