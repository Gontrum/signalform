import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { ok } from '@signalform/shared'
import { useI18nStore } from '@/app/i18nStore'
import { searchTags, startGenreRadio } from '@/platform/api/genreRadioApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(async () => ok({ personalRadioEnabled: false })),
}))
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(async () => ok({ suggestions: [], query: '' })),
  fetchFullResults: vi.fn(async () =>
    ok({ tracks: [], albums: [], artists: [], tags: [], query: '', totalResults: 0 }),
  ),
}))
vi.mock('@/platform/api/tagsApi', () => ({
  getTagAlbumsPage: vi.fn(async () => ok({ albums: [], hasMore: false, totalCandidates: 0 })),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(),
  startGenreRadio: vi.fn(),
}))

const mockSearchTags = vi.mocked(searchTags)
const mockStartGenreRadio = vi.mocked(startGenreRadio)

const BUTTON = '[data-testid="genre-radio-from-search-button"]'
const ERROR = '[data-testid="genre-radio-search-error"]'

type Genres = Awaited<ReturnType<typeof searchTags>>

const genres = (...names: readonly string[]): Genres =>
  names.map((name) => ({ name, count: 0, url: 'https://example.com' }))

const mountPanel = async (path: string): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], path)
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const submit = async (wrapper: VueWrapper, text: string): Promise<void> => {
  const input = wrapper.get('[data-testid="search-input"]')
  await input.setValue(text)
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

describe('SearchPanel — genre radio', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    mockSearchTags.mockResolvedValue(genres('acid jazz', 'jazz'))
    mockStartGenreRadio.mockResolvedValue({ genreName: 'jazz', tracksAdded: 5 })
  })

  it.each(['/?q=jazz&full=true', '/?q=jazz&tag=sacd&full=true'])(
    'names the genre in both languages at %s',
    async (path) => {
      const wrapper = await mountPanel(path)
      expect(wrapper.get(BUTTON).text()).toBe('Start "jazz" radio')

      useI18nStore().setLanguage('de')
      await nextTick()

      expect(wrapper.get(BUTTON).text()).toBe('Radio „jazz“ starten')
    },
  )

  it('keeps dollar patterns in a genre name as they are', async () => {
    mockSearchTags.mockResolvedValue(genres("$$ja$'zz"))
    const wrapper = await mountPanel('/?q=jazz&full=true')

    expect(wrapper.get(BUTTON).text()).toBe('Start "$$ja$\'zz" radio')
  })

  it('sits below the sticky field and above the results', async () => {
    const wrapper = await mountPanel('/?q=jazz&full=true')
    const field = wrapper.get('[data-testid="search-field"]').element
    const button = wrapper.get(BUTTON).element
    const results = wrapper.get('[data-testid="empty-state"]').element

    expect(field.contains(button)).toBe(false)
    expect(field.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(button.compareDocumentPosition(results)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it.each([
    ['the text is no genre', 'miles davis', genres('jazz')],
    ['only a prefix matches', 'jaz', genres('jazz', 'jazz fusion')],
    ['the lookup fails', 'jazz', genres()],
  ])('offers no radio when %s', async (_, text, found) => {
    mockSearchTags.mockResolvedValue(found)
    const wrapper = await mountPanel(`/?q=${encodeURIComponent(text)}&full=true`)

    expect(mockSearchTags).toHaveBeenCalledWith(text)
    expect(wrapper.find(BUTTON).exists()).toBe(false)
  })

  it('asks for no genre on the home view or with a tag alone', async () => {
    await mountPanel('/')
    await mountPanel('/?tag=sacd&full=true')

    expect(mockSearchTags).not.toHaveBeenCalled()
  })

  it('follows the submitted text, not the text being typed', async () => {
    const wrapper = await mountPanel('/?q=jazz&full=true')

    await wrapper.get('[data-testid="search-input"]').setValue('miles')
    expect(wrapper.get(BUTTON).text()).toBe('Start "jazz" radio')

    await submit(wrapper, 'miles')
    expect(wrapper.find(BUTTON).exists()).toBe(false)
    expect(mockSearchTags.mock.calls).toEqual([['jazz'], ['miles']])
  })

  it('ignores a late answer for the previous text', async () => {
    const older = Promise.withResolvers<Genres>()
    mockSearchTags.mockReturnValueOnce(older.promise).mockResolvedValueOnce(genres('punk'))
    const wrapper = await mountPanel('/?q=jazz&full=true')
    await submit(wrapper, 'punk')

    older.resolve(genres('jazz'))
    await flushPromises()

    expect(wrapper.get(BUTTON).text()).toBe('Start "punk" radio')
  })

  it('shows progress and starts with the spelling of the genre', async () => {
    mockSearchTags.mockResolvedValue(genres('Hip-Hop'))
    const start = Promise.withResolvers<Awaited<ReturnType<typeof startGenreRadio>>>()
    mockStartGenreRadio.mockReturnValue(start.promise)
    const wrapper = await mountPanel('/?q=hip%20hop&full=true')

    await wrapper.get(BUTTON).trigger('click')
    expect(mockStartGenreRadio.mock.calls).toEqual([['Hip-Hop']])
    expect(wrapper.get(BUTTON).text()).toBe('Searching…')
    expect(wrapper.get(BUTTON).attributes('disabled')).toBeDefined()

    start.resolve({ genreName: 'Hip-Hop', tracksAdded: 5 })
    await flushPromises()
    expect(wrapper.get(BUTTON).text()).toBe('Start "Hip-Hop" radio')
    expect(wrapper.find(ERROR).exists()).toBe(false)
  })

  it.each([
    ['answers null', async (): Promise<null> => null],
    ['rejects', async (): Promise<null> => Promise.reject(new TypeError('Failed to fetch'))],
  ])('shows an error and can be retried when the start %s', async (_, start) => {
    mockStartGenreRadio.mockImplementation(start)
    const wrapper = await mountPanel('/?q=jazz&full=true')

    await wrapper.get(BUTTON).trigger('click')
    await flushPromises()

    expect(wrapper.get(ERROR).text()).toBe('Could not start radio')
    expect(wrapper.get(ERROR).classes()).toContain('text-error-content')
    expect(wrapper.get(BUTTON).attributes('disabled')).toBeUndefined()
  })
})
