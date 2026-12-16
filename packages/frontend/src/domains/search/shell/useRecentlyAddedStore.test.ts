import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@signalform/shared'
import { getLibraryAlbums } from '@/platform/api/libraryApi'
import { setupTestEnv } from '@/test-utils'
import { useRecentlyAddedStore } from './useRecentlyAddedStore'

vi.mock('@/platform/api/libraryApi', () => ({ getLibraryAlbums: vi.fn() }))

type Answer = Awaited<ReturnType<typeof getLibraryAlbums>>

const mockGetLibraryAlbums = vi.mocked(getLibraryAlbums)

const answerWith = (...titles: readonly string[]): Answer =>
  ok({
    albums: titles.map((title) => ({
      id: `id-${title}`,
      title,
      artist: 'Artist',
      releaseYear: null,
      coverArtUrl: '',
    })),
    hasMore: true,
  })

const failure: Answer = err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' })

const titles = (): readonly string[] => useRecentlyAddedStore().albums.map(({ title }) => title)

describe('useRecentlyAddedStore', () => {
  beforeEach(() => {
    setupTestEnv()
    mockGetLibraryAlbums.mockReset()
  })

  it('starts unanswered and without a request', () => {
    const store = useRecentlyAddedStore()

    expect(store.albums).toEqual([])
    expect(store.hasAnswered).toBe(false)
    expect(mockGetLibraryAlbums).not.toHaveBeenCalled()
  })

  it('asks once for the 20 most recently added albums and keeps their order', async () => {
    mockGetLibraryAlbums.mockResolvedValue(answerWith('Zebra', 'Anthem', 'Mono'))
    const store = useRecentlyAddedStore()

    await store.refresh()

    expect(mockGetLibraryAlbums.mock.calls).toEqual([[20, 0, { sort: 'recently-added' }]])
    expect(titles()).toEqual(['Zebra', 'Anthem', 'Mono'])
    expect(store.hasAnswered).toBe(true)
  })

  it.each([
    ['an empty library', answerWith()],
    ['a failed first load', failure],
  ])('is answered but empty after %s', async (_, answer) => {
    mockGetLibraryAlbums.mockResolvedValue(answer)
    const store = useRecentlyAddedStore()

    await store.refresh()

    expect(store.albums).toEqual([])
    expect(store.hasAnswered).toBe(true)
  })

  it('shows the old albums during a refresh and the new ones after it', async () => {
    const pending = Promise.withResolvers<Answer>()
    mockGetLibraryAlbums.mockResolvedValueOnce(answerWith('Old'))
    mockGetLibraryAlbums.mockReturnValueOnce(pending.promise)
    const store = useRecentlyAddedStore()
    await store.refresh()

    const refreshed = store.refresh()
    expect(titles()).toEqual(['Old'])
    expect(store.hasAnswered).toBe(true)

    pending.resolve(answerWith('New', 'Old'))
    await refreshed
    expect(titles()).toEqual(['New', 'Old'])
  })

  it('keeps the old albums when a refresh fails', async () => {
    mockGetLibraryAlbums.mockResolvedValueOnce(answerWith('Old'))
    mockGetLibraryAlbums.mockResolvedValueOnce(failure)
    const store = useRecentlyAddedStore()

    await store.refresh()
    await store.refresh()

    expect(mockGetLibraryAlbums).toHaveBeenCalledTimes(2)
    expect(titles()).toEqual(['Old'])
  })

  it('ignores an older answer that arrives after a newer one', async () => {
    const slow = Promise.withResolvers<Answer>()
    mockGetLibraryAlbums.mockReturnValueOnce(slow.promise)
    mockGetLibraryAlbums.mockResolvedValueOnce(answerWith('Newer'))
    const store = useRecentlyAddedStore()

    const first = store.refresh()
    await store.refresh()
    slow.resolve(answerWith('Older'))
    await first

    expect(titles()).toEqual(['Newer'])
  })

  it('shows an older answer that arrives after a newer request failed', async () => {
    const slow = Promise.withResolvers<Answer>()
    mockGetLibraryAlbums.mockReturnValueOnce(slow.promise)
    mockGetLibraryAlbums.mockResolvedValueOnce(failure)
    const store = useRecentlyAddedStore()

    const first = store.refresh()
    await store.refresh()
    expect(store.hasAnswered).toBe(true)
    expect(titles()).toEqual([])

    slow.resolve(answerWith('Slow'))
    await first
    expect(titles()).toEqual(['Slow'])
  })

  it('shows an older answer while a newer request is still running', async () => {
    const newer = Promise.withResolvers<Answer>()
    mockGetLibraryAlbums.mockResolvedValueOnce(answerWith('Older'))
    mockGetLibraryAlbums.mockReturnValueOnce(newer.promise)
    const store = useRecentlyAddedStore()

    const first = store.refresh()
    const second = store.refresh()
    await first
    expect(titles()).toEqual(['Older'])

    newer.resolve(answerWith('Newer'))
    await second
    expect(titles()).toEqual(['Newer'])
  })
})
