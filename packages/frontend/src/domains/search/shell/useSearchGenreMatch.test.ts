import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { effectScope, ref, type Ref } from 'vue'
import { searchTags, startGenreRadio } from '@/platform/api/genreRadioApi'
import { useSearchGenreMatch } from './useSearchGenreMatch'

vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(),
  startGenreRadio: vi.fn(),
}))

const mockSearchTags = vi.mocked(searchTags)
const mockStartGenreRadio = vi.mocked(startGenreRadio)

type Genres = Awaited<ReturnType<typeof searchTags>>
type Started = Awaited<ReturnType<typeof startGenreRadio>>

const genre = (name: string): Genres[number] => ({ name, count: 0, url: 'https://example.com' })

const useMatch = (text: Ref<string | undefined>): ReturnType<typeof useSearchGenreMatch> =>
  effectScope().run(() => useSearchGenreMatch(text)) ?? expect.fail('scope is inactive')

describe('useSearchGenreMatch', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockSearchTags.mockImplementation(async (query) => [genre(`${query} fusion`), genre(query)])
    mockStartGenreRadio.mockResolvedValue({ genreName: 'jazz', tracksAdded: 5 })
  })

  it('looks the text up on creation and again when it changes', async () => {
    const text = ref<string | undefined>('jazz')
    const { matchedGenre } = useMatch(text)
    await flushPromises()
    expect(matchedGenre.value).toBe('jazz')

    text.value = 'punk'
    expect(matchedGenre.value).toBeUndefined()
    await flushPromises()

    expect(matchedGenre.value).toBe('punk')
    expect(mockSearchTags.mock.calls).toEqual([['jazz'], ['punk']])
  })

  it.each([undefined, ''])('sends no request for the text %j', async (empty) => {
    const { matchedGenre } = useMatch(ref(empty))
    await flushPromises()

    expect(matchedGenre.value).toBeUndefined()
    expect(mockSearchTags).not.toHaveBeenCalled()
  })

  it('hides the match when the text is cleared', async () => {
    const text = ref<string | undefined>('jazz')
    const { matchedGenre } = useMatch(text)
    await flushPromises()

    text.value = undefined

    expect(matchedGenre.value).toBeUndefined()
    expect(mockSearchTags).toHaveBeenCalledTimes(1)
  })

  it('ignores a late answer for an older text', async () => {
    const older = Promise.withResolvers<Genres>()
    mockSearchTags.mockReturnValueOnce(older.promise)
    const text = ref<string | undefined>('jazz')
    const { matchedGenre } = useMatch(text)
    text.value = 'punk'
    await flushPromises()
    expect(matchedGenre.value).toBe('punk')

    older.resolve([genre('jazz')])
    await flushPromises()

    expect(matchedGenre.value).toBe('punk')
  })

  it('starts radio with the spelling of the genre, not of the text', async () => {
    mockSearchTags.mockResolvedValue([genre('Hip-Hop')])
    const { handleGenreRadioStart, genreRadioLoading, genreRadioError } = useMatch(ref('hip hop'))
    await flushPromises()

    const pending = handleGenreRadioStart()
    expect(genreRadioLoading.value).toBe(true)
    await pending

    expect(mockStartGenreRadio.mock.calls).toEqual([['Hip-Hop']])
    expect(genreRadioLoading.value).toBe(false)
    expect(genreRadioError.value).toBe(false)
  })

  it('starts nothing without a match', async () => {
    mockSearchTags.mockResolvedValue([])
    const { handleGenreRadioStart, genreRadioLoading } = useMatch(ref('miles'))
    await flushPromises()

    await handleGenreRadioStart()

    expect(mockStartGenreRadio).not.toHaveBeenCalled()
    expect(genreRadioLoading.value).toBe(false)
  })

  it('starts only once while a start is running', async () => {
    const { handleGenreRadioStart } = useMatch(ref('jazz'))
    await flushPromises()

    await Promise.all([handleGenreRadioStart(), handleGenreRadioStart()])

    expect(mockStartGenreRadio).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['answers null', async (): Promise<Started> => null],
    ['rejects', async (): Promise<Started> => Promise.reject(new TypeError('Failed to fetch'))],
  ])('ends loading with an error when the start %s, until the text changes', async (_, start) => {
    mockStartGenreRadio.mockImplementation(start)
    const text = ref<string | undefined>('jazz')
    const { handleGenreRadioStart, genreRadioLoading, genreRadioError } = useMatch(text)
    await flushPromises()

    await handleGenreRadioStart()
    expect(genreRadioLoading.value).toBe(false)
    expect(genreRadioError.value).toBe(true)

    text.value = 'punk'
    expect(genreRadioError.value).toBe(false)
  })

  it('does not blame a new text for the failed start of an older one', async () => {
    const start = Promise.withResolvers<Started>()
    mockStartGenreRadio.mockReturnValue(start.promise)
    const text = ref<string | undefined>('jazz')
    const { handleGenreRadioStart, genreRadioLoading, genreRadioError } = useMatch(text)
    await flushPromises()
    const pending = handleGenreRadioStart()

    text.value = 'punk'
    start.resolve(null)
    await pending

    expect(genreRadioLoading.value).toBe(false)
    expect(genreRadioError.value).toBe(false)
  })
})
