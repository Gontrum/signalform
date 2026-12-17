import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useToastStore } from '@/app/toastStore'
import { addToQueueOutcomes, playNextOutcomes, setupTestEnv } from '@/test-utils'
import {
  addAlbumToQueue,
  addTidalSearchAlbumToQueue,
  addToQueue,
  addTrackListToQueue,
  insertAlbumNext,
  insertNext,
} from '@/platform/api/queueApi'
import type { AlbumResult } from '../core/types'
import { useSearchResultsActions } from './useSearchResultsActions'

const fetchQueue = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addAlbumToQueue: vi.fn(),
  addTrackListToQueue: vi.fn(),
  addTidalSearchAlbumToQueue: vi.fn(),
  insertNext: vi.fn(),
  insertAlbumNext: vi.fn(),
}))

vi.mock('@/domains/playback/shell/usePlaybackStore', () => ({ usePlaybackStore: vi.fn() }))

vi.mock('@/domains/queue/shell/useQueueStore', () => ({
  useQueueStore: (): unknown => ({ fetchQueue }),
}))

const track = {
  id: 'track-1',
  title: 'Toxic',
  artist: 'Britney Spears',
  album: 'In the Zone',
  url: 'file:///toxic.flac',
  source: 'local',
} as const

const libraryAlbum: AlbumResult = {
  id: 'result-1',
  albumId: '42',
  title: 'In the Zone',
  artist: 'Britney Spears',
  source: 'local',
  trackCount: 1,
  trackUrls: [track.url],
}

const trackListAlbum: AlbumResult = {
  id: 'result-2',
  title: 'Blackout',
  artist: 'Britney Spears',
  source: 'qobuz',
  trackCount: 3,
  trackUrls: ['qobuz://1.flac', '', 'qobuz://3.flac'],
}

const tidalAlbum: AlbumResult = { ...trackListAlbum, id: 'result-3', source: 'tidal' }

const unplayableAlbum: AlbumResult = { ...trackListAlbum, trackUrls: [] }

const callers = [
  {
    name: 'album',
    album: libraryAlbum,
    endRequest: addAlbumToQueue,
    endArgs: ['42'],
    nextRequest: insertAlbumNext,
    nextArgs: ['42'],
  },
  {
    name: 'track list',
    album: trackListAlbum,
    endRequest: addTrackListToQueue,
    endArgs: [trackListAlbum.trackUrls],
    nextRequest: insertNext,
    nextArgs: [['qobuz://1.flac', 'qobuz://3.flac']],
  },
  {
    name: 'Tidal album',
    album: tidalAlbum,
    endRequest: addTidalSearchAlbumToQueue,
    endArgs: ['Blackout', 'Britney Spears', tidalAlbum.trackUrls],
    nextRequest: insertNext,
    nextArgs: [['qobuz://1.flac', 'qobuz://3.flac']],
  },
] as const

const requests = [
  addToQueue,
  addAlbumToQueue,
  addTrackListToQueue,
  addTidalSearchAlbumToQueue,
  insertNext,
  insertAlbumNext,
]

const answerWith = (result: (typeof addToQueueOutcomes)[number]['result']): void => {
  requests.forEach((request) => {
    vi.mocked<(...args: readonly never[]) => Promise<unknown>>(request).mockResolvedValue(result)
  })
}

const requestCount = (): number =>
  requests.reduce((count, request) => count + vi.mocked(request).mock.calls.length, 0)

const expectToast = (message: string, variant: string): void => {
  expect(useToastStore().current).toMatchObject({ message, variant })
  useToastStore().dismiss()
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('search results — toast after adding a track', () => {
  it.each(addToQueueOutcomes)('at the end, $language: "$message"', async (outcome) => {
    setupTestEnv().setLanguage(outcome.language)
    answerWith(outcome.result)
    const actions = useSearchResultsActions({})

    await actions.handleAddToQueue(track, 'end')

    expect(addToQueue).toHaveBeenCalledExactlyOnceWith(track.url)
    expect(requestCount()).toBe(1)
    expect(actions.trackQueueState(track)).toBe(outcome.result.ok ? 'success' : 'error')
    expect(fetchQueue).toHaveBeenCalledTimes(outcome.result.ok ? 1 : 0)
    expectToast(outcome.message, outcome.variant)
  })

  it.each(playNextOutcomes)('next, $language: "$message"', async (outcome) => {
    setupTestEnv().setLanguage(outcome.language)
    answerWith(outcome.result)
    const actions = useSearchResultsActions({})

    await actions.handleAddToQueue(track, 'next')

    expect(insertNext).toHaveBeenCalledExactlyOnceWith([track.url])
    expect(requestCount()).toBe(1)
    expect(actions.trackQueueState(track)).toBe(outcome.result.ok ? 'success' : 'error')
    expect(fetchQueue).toHaveBeenCalledTimes(outcome.result.ok ? 1 : 0)
    expectToast(outcome.message, outcome.variant)
  })
})

describe.each(callers)(
  'search results — toast after adding a $name',
  ({ album, endRequest, endArgs, nextRequest, nextArgs }) => {
    it.each(addToQueueOutcomes)('at the end, $language: "$message"', async (outcome) => {
      setupTestEnv().setLanguage(outcome.language)
      answerWith(outcome.result)
      const actions = useSearchResultsActions({})

      await actions.handleAddAlbumToQueue(album, 'end')

      expect(endRequest).toHaveBeenCalledExactlyOnceWith(...endArgs)
      expect(requestCount()).toBe(1)
      expect(actions.albumQueueSuccess.items.value.has(album.id)).toBe(outcome.result.ok)
      expect(actions.albumQueueError.items.value.has(album.id)).toBe(!outcome.result.ok)
      expect(fetchQueue).toHaveBeenCalledTimes(outcome.result.ok ? 1 : 0)
      expectToast(outcome.message, outcome.variant)
    })

    it.each(playNextOutcomes)('next, $language: "$message"', async (outcome) => {
      setupTestEnv().setLanguage(outcome.language)
      answerWith(outcome.result)
      const actions = useSearchResultsActions({})

      await actions.handleAddAlbumToQueue(album, 'next')

      expect(nextRequest).toHaveBeenCalledExactlyOnceWith(...nextArgs)
      expect(requestCount()).toBe(1)
      expect(actions.albumQueueSuccess.items.value.has(album.id)).toBe(outcome.result.ok)
      expect(actions.albumQueueError.items.value.has(album.id)).toBe(!outcome.result.ok)
      expect(fetchQueue).toHaveBeenCalledTimes(outcome.result.ok ? 1 : 0)
      expectToast(outcome.message, outcome.variant)
    })
  },
)

describe('search results — nothing to add', () => {
  it.each(['next', 'end'] as const)('sends nothing without track urls (%s)', async (placement) => {
    setupTestEnv()
    const actions = useSearchResultsActions({})

    await actions.handleAddAlbumToQueue(unplayableAlbum, placement)

    expect(requestCount()).toBe(0)
    expect(useToastStore().current).toBeUndefined()
  })
})
