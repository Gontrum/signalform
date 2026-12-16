import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import type { Router } from 'vue-router'
import { ok } from '@signalform/shared'
import { useI18nStore } from '@/app/i18nStore'
import { fetchAutocomplete } from '@/platform/api/searchApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import { useSearchStore } from '../shell/useSearchStore'
import SearchPanel from './SearchPanel.vue'

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): { readonly isPhone: typeof isPhone } => ({ isPhone }),
}))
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
    ok({ tracks: [], albums: [], artists: [], tags: [], query: '', totalResults: 0 }),
  ),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(async () => []),
  startGenreRadio: vi.fn(),
}))

const mockFetchAutocomplete = vi.mocked(fetchAutocomplete)

const RESULTS = '/?q=miles&full=true'
const CLEAR = '[data-testid="back-button"]'
const INPUT = '[data-testid="search-input"]'
const FIELD = '[data-testid="search-field"]'

const milesSuggestions = ok({
  suggestions: [{ id: '1', type: 'artist' as const, artist: 'Miles Davis' }],
  query: 'miles d',
})

const mountPanel = async (
  path: string,
): Promise<{ readonly wrapper: VueWrapper; readonly router: Router }> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], path)
  const wrapper = mount(SearchPanel, {
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router }
}

enableAutoUnmount(afterEach)

describe('SearchPanel — results chrome', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    mockFetchAutocomplete.mockResolvedValue(milesSuggestions)
    isPhone.value = false
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['phone', true],
    ['desktop', false],
  ])('has one h1 and no results heading on %s', async (_, phone) => {
    isPhone.value = phone
    const { wrapper } = await mountPanel(RESULTS)

    expect(wrapper.findAll('h1').map((heading) => heading.text())).toEqual(['Search'])
    expect(wrapper.text()).not.toContain('Results for')

    useI18nStore().setLanguage('de')
    await nextTick()

    expect(wrapper.findAll('h1').map((heading) => heading.text())).toEqual(['Suche'])
    expect(wrapper.text()).not.toContain('Ergebnisse für')
  })

  it('names the clear button in both languages', async () => {
    const { wrapper } = await mountPanel(RESULTS)
    const clear = wrapper.get(CLEAR)
    expect(clear.attributes('aria-label')).toBe('Clear search')
    expect(clear.attributes('type')).toBe('button')
    expect(clear.get('svg').attributes('aria-hidden')).toBe('true')

    useI18nStore().setLanguage('de')
    await nextTick()

    expect(clear.attributes('aria-label')).toBe('Suche leeren')
  })

  it('keeps the field sticky and makes it clearable only over the results', async () => {
    const { wrapper, router } = await mountPanel('/')
    const homeFieldClasses = wrapper.get(FIELD).classes()
    expect(wrapper.get(INPUT).classes()).toContain('px-4')
    expect(wrapper.find(CLEAR).exists()).toBe(false)

    await router.push(RESULTS)
    await flushPromises()

    expect(wrapper.get(FIELD).classes()).toEqual(
      expect.arrayContaining(['sticky', 'top-0', 'z-raised', 'bg-surface']),
    )
    expect(homeFieldClasses).toEqual(wrapper.get(FIELD).classes())
    expect(wrapper.get(INPUT).classes()).toContain('pr-12')
    expect(wrapper.get(INPUT).classes()).not.toContain('px-4')
    expect(wrapper.get(FIELD).find(CLEAR).exists()).toBe(true)
  })

  it('hangs the suggestions and the length hint on the field', async () => {
    vi.useFakeTimers()
    const { wrapper } = await mountPanel(RESULTS)

    await wrapper.get(INPUT).setValue('miles d')
    expect(wrapper.get(FIELD).find('[data-testid="autocomplete-dropdown"]').exists()).toBe(true)

    await wrapper.get(INPUT).setValue('m')
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.get(FIELD).find('[data-testid="min-length-hint"]').exists()).toBe(true)

    await wrapper.get(CLEAR).trigger('click')
    expect(wrapper.find('[data-testid="min-length-hint"]').exists()).toBe(false)
  })

  it('focuses the field within the click and returns to an empty home', async () => {
    const { wrapper, router } = await mountPanel(RESULTS)
    const input = wrapper.get<HTMLInputElement>(INPUT).element
    input.blur()

    wrapper.get<HTMLButtonElement>(CLEAR).element.click()
    expect(document.activeElement).toBe(input)
    await flushPromises()

    expect(wrapper.find('[data-testid="search-home"]').exists()).toBe(true)
    expect(wrapper.get(INPUT).element).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('')
    expect(router.currentRoute.value.query).toEqual({})
    expect(useSearchStore().fullResults).toBeNull()
  })

  it('drops the highlighted suggestion when cleared', async () => {
    vi.useFakeTimers()
    const { wrapper } = await mountPanel(RESULTS)
    await wrapper.get(INPUT).setValue('miles d')
    await vi.advanceTimersByTimeAsync(300)
    await wrapper.get(INPUT).trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.get(INPUT).attributes('aria-activedescendant')).toBe('suggestion-item-0')

    await wrapper.get(CLEAR).trigger('click')
    await flushPromises()

    expect(wrapper.get(INPUT).attributes('aria-activedescendant')).toBeUndefined()
    expect(wrapper.get(INPUT).attributes('aria-expanded')).toBe('false')
  })

  it('sends no request for a text cleared before the debounce ends', async () => {
    vi.useFakeTimers()
    const { wrapper } = await mountPanel(RESULTS)
    await wrapper.get(INPUT).setValue('miles d')
    await vi.advanceTimersByTimeAsync(100)

    await wrapper.get(CLEAR).trigger('click')
    await vi.advanceTimersByTimeAsync(1000)

    expect(mockFetchAutocomplete).not.toHaveBeenCalled()
    expect(useSearchStore().autocompleteSuggestions).toEqual([])
  })

  it('keeps the list closed when the request for the cleared text answers late', async () => {
    vi.useFakeTimers()
    const late = Promise.withResolvers<typeof milesSuggestions>()
    mockFetchAutocomplete.mockReturnValue(late.promise)
    const { wrapper } = await mountPanel(RESULTS)
    await wrapper.get(INPUT).setValue('miles d')
    await vi.advanceTimersByTimeAsync(300)
    expect(mockFetchAutocomplete).toHaveBeenCalledTimes(1)

    await wrapper.get(CLEAR).trigger('click')
    late.resolve(milesSuggestions)
    await vi.advanceTimersByTimeAsync(1000)

    expect(useSearchStore().autocompleteSuggestions).toEqual([])
    expect(wrapper.find('[data-testid="results-count"]').exists()).toBe(false)
  })

  it.each([
    ['/', 'search-home'],
    ['/?tag=vinyl', 'search-home'],
    [RESULTS, 'full-results-list'],
    ['/?q=miles&tag=vinyl&full=true', 'full-results-list'],
  ])('offers no format tags at %s', async (path, pane) => {
    const { wrapper } = await mountPanel(path)

    expect(wrapper.get(`[data-testid="${pane}"]`).find(INPUT).exists()).toBe(true)
    expect(wrapper.findAll('[data-testid^="tag-"]')).toEqual([])
  })
})
