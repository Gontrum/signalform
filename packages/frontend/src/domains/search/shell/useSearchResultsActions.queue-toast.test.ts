import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useToastStore } from '@/app/toastStore'
import { addToQueueOutcomes, setupTestEnv } from '@/test-utils'
import {
  addAlbumToQueue,
  addTidalSearchAlbumToQueue,
  addToQueue,
  addTrackListToQueue,
} from '@/platform/api/queueApi'
import { useSearchResultsActions } from './useSearchResultsActions'

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addAlbumToQueue: vi.fn(),
  addTrackListToQueue: vi.fn(),
  addTidalSearchAlbumToQueue: vi.fn(),
}))

vi.mock('@/domains/playback/shell/usePlaybackStore', () => ({ usePlaybackStore: vi.fn() }))

vi.mock('@/domains/queue/shell/useQueueStore', () => ({
  useQueueStore: (): unknown => ({ fetchQueue: vi.fn().mockResolvedValue(undefined) }),
}))

type Actions = ReturnType<typeof useSearchResultsActions>

const track = {
  id: 'track-1',
  title: 'Toxic',
  artist: 'Britney Spears',
  album: 'In the Zone',
  url: 'file:///toxic.flac',
  source: 'local',
} as const

const callers = [
  {
    name: 'track',
    request: addToQueue,
    add: async (actions: Actions): Promise<void> => await actions.handleAddToQueue(track),
  },
  {
    name: 'album',
    request: addAlbumToQueue,
    add: async (actions: Actions): Promise<void> =>
      await actions.handleAddAlbumToQueue('42', 'result-1'),
  },
  {
    name: 'track list',
    request: addTrackListToQueue,
    add: async (actions: Actions): Promise<void> =>
      await actions.handleAddTrackListToQueue([track.url], 'result-1'),
  },
  {
    name: 'Tidal album',
    request: addTidalSearchAlbumToQueue,
    add: async (actions: Actions): Promise<void> =>
      await actions.handleAddTidalSearchAlbumToQueue('Title', 'Artist', [track.url], 'result-1'),
  },
] as const

describe.each(callers)('search results — toast after adding a $name', ({ request, add }) => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each(addToQueueOutcomes)('$language: "$message"', async (outcome) => {
    setupTestEnv().setLanguage(outcome.language)
    vi.mocked(request).mockResolvedValue(outcome.result)

    await add(useSearchResultsActions({}))

    expect(request).toHaveBeenCalledTimes(1)
    const { message, variant } = outcome
    expect(useToastStore().current).toMatchObject({ message, variant })
    useToastStore().dismiss()
  })
})

describe('search results — nothing to add', () => {
  it('shows no toast for an album without track urls', async () => {
    setupTestEnv()
    const actions = useSearchResultsActions({})

    await actions.handleAddTrackListToQueue([], 'result-1')
    await actions.handleAddTidalSearchAlbumToQueue('Title', 'Artist', undefined, 'result-1')

    expect(useToastStore().current).toBeUndefined()
  })
})
