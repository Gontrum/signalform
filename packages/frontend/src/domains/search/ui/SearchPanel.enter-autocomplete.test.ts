import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { fetchAutocomplete } from '@/platform/api/searchApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import { useSearchStore } from '../shell/useSearchStore'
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
  fetchAutocomplete: vi.fn(),
  fetchFullResults: vi.fn(async () =>
    ok({ tracks: [], albums: [], artists: [], tags: [], query: 'miles', totalResults: 0 }),
  ),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(async () => []),
  startGenreRadio: vi.fn(),
}))

const mockFetchAutocomplete = vi.mocked(fetchAutocomplete)

const HINT = '[data-testid="min-length-hint"]'
const INPUT = '[data-testid="search-input"]'

const mountPanel = async (): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], '/')
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const pressEnter = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get(INPUT).trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

describe('SearchPanel — Enter closes the autocomplete', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('removes the length hint when Enter comes before the debounce ends', async () => {
    const wrapper = await mountPanel()
    await wrapper.get(INPUT).setValue('m')
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.find(HINT).exists()).toBe(true)

    await wrapper.get(INPUT).setValue('miles')
    await vi.advanceTimersByTimeAsync(100)
    await pressEnter(wrapper)
    await vi.advanceTimersByTimeAsync(1000)

    expect(wrapper.find('[data-testid="full-results-list"]').exists()).toBe(true)
    expect(wrapper.find(HINT).exists()).toBe(false)
    expect(mockFetchAutocomplete).not.toHaveBeenCalled()
  })

  it('drops the suggestions of a request that answers after Enter', async () => {
    const running = Promise.withResolvers<Awaited<ReturnType<typeof fetchAutocomplete>>>()
    mockFetchAutocomplete.mockReturnValue(running.promise)
    const wrapper = await mountPanel()
    await wrapper.get(INPUT).setValue('miles')
    await vi.advanceTimersByTimeAsync(300)
    expect(mockFetchAutocomplete).toHaveBeenCalledTimes(1)

    await pressEnter(wrapper)
    running.resolve(
      ok({ suggestions: [{ id: '1', type: 'artist', artist: 'Miles Davis' }], query: 'miles' }),
    )
    await flushPromises()
    await wrapper.get(INPUT).trigger('keydown', { key: 'ArrowDown' })

    expect(useSearchStore().autocompleteSuggestions).toEqual([])
    expect(wrapper.get(INPUT).attributes('aria-expanded')).toBe('false')
    expect(wrapper.get(INPUT).attributes('aria-activedescendant')).toBeUndefined()
  })
})
