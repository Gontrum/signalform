import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { useToastStore } from '@/app/toastStore'
import {
  addToQueueOutcomes,
  chooseFromQueueMenu,
  createTestRouter,
  playNextOutcomes,
  setupTestEnv,
} from '@/test-utils'
import { getAlbumDetail } from '@/platform/api/albumApi'
import {
  addAlbumToQueue,
  addTidalSearchAlbumToQueue,
  addToQueue,
  insertAlbumNext,
  insertNext,
} from '@/platform/api/queueApi'
import AlbumDetailView from './AlbumDetailView.vue'

vi.mock('@/platform/api/albumApi', () => ({ getAlbumDetail: vi.fn() }))

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return mockPlaybackApiModule()
})

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addAlbumToQueue: vi.fn(),
  addTidalSearchAlbumToQueue: vi.fn(),
  insertNext: vi.fn(),
  insertAlbumNext: vi.fn(),
}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  const { err } = await import('@signalform/shared')
  return {
    ...actual,
    getAlbumEnrichment: vi.fn().mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' })),
  }
})

const TIDAL_SEARCH_PATH = '/tidal-search-album?title=Mezzanine&artist=Massive+Attack'
const TIDAL_URLS = ['tidal://1.flc', 'tidal://2.flc']

const atTheEnd = { item: 'add-to-end', outcomes: addToQueueOutcomes } as const
const next = { item: 'play-next', outcomes: playNextOutcomes } as const

const callers = [
  {
    ...atTheEnd,
    name: 'track',
    path: '/album/42',
    testid: 'track-row-menu',
    request: addToQueue,
    args: ['file:///angel.flac'],
  },
  {
    ...next,
    name: 'track',
    path: '/album/42',
    testid: 'track-row-menu',
    request: insertNext,
    args: [['file:///angel.flac']],
  },
  {
    ...atTheEnd,
    name: 'album',
    path: '/album/42',
    testid: 'album-menu',
    request: addAlbumToQueue,
    args: ['42'],
  },
  {
    ...next,
    name: 'album',
    path: '/album/42',
    testid: 'album-menu',
    request: insertAlbumNext,
    args: ['42'],
  },
  {
    ...atTheEnd,
    name: 'Tidal search album',
    path: TIDAL_SEARCH_PATH,
    testid: 'album-menu',
    request: addTidalSearchAlbumToQueue,
    args: ['Mezzanine', 'Massive Attack', TIDAL_URLS],
  },
  {
    ...next,
    name: 'Tidal search album',
    path: TIDAL_SEARCH_PATH,
    testid: 'album-menu',
    request: insertNext,
    args: [TIDAL_URLS],
  },
] as const

const allRequests = (): number =>
  [addToQueue, addAlbumToQueue, addTidalSearchAlbumToQueue, insertNext, insertAlbumNext].reduce(
    (count, request) => count + vi.mocked(request).mock.calls.length,
    0,
  )

const mountAt = async (
  path: string,
  trackUrls: readonly string[] = TIDAL_URLS,
): Promise<VueWrapper> => {
  vi.mocked(getAlbumDetail).mockResolvedValue(
    ok({
      id: '42',
      title: 'Mezzanine',
      artist: 'Massive Attack',
      releaseYear: 1998,
      coverArtUrl: null,
      tracks: [
        {
          id: '1',
          trackNumber: 1,
          title: 'Angel',
          artist: 'Massive Attack',
          duration: 379,
          url: 'file:///angel.flac',
        },
      ],
    }),
  )
  const router = await createTestRouter(
    [
      { path: '/album/:albumId', name: 'album-detail', component: AlbumDetailView },
      { path: '/tidal-search-album', name: 'tidal-search-album', component: AlbumDetailView },
    ],
    path,
  )
  window.history.replaceState({ ...window.history.state, trackUrls }, '')
  const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe.each(callers)(
  'album page — $item for a $name',
  ({ path, testid, item, outcomes, request, args }) => {
    beforeEach(() => {
      vi.clearAllMocks()
    })

    it.each(outcomes)('$language: "$message"', async (outcome) => {
      setupTestEnv().setLanguage(outcome.language)
      vi.mocked<(...args: readonly never[]) => Promise<unknown>>(request).mockResolvedValue(
        outcome.result,
      )
      const wrapper = await mountAt(path)
      expect(useToastStore().current).toBeUndefined()

      await chooseFromQueueMenu(wrapper.get(`[data-testid="${testid}"]`), item)
      await flushPromises()

      expect(request).toHaveBeenCalledExactlyOnceWith(...args)
      expect(allRequests()).toBe(1)
      const { message, variant } = outcome
      expect(useToastStore().current).toMatchObject({ message, variant })
      const icon = variant === 'error' ? 'queue-menu-error' : 'queue-menu-success'
      expect(
        wrapper.get(`[data-testid="${testid}"]`).find(`[data-testid="${icon}"]`).exists(),
      ).toBe(true)
      useToastStore().dismiss()
      wrapper.unmount()
    })
  },
)

describe('album page — a Tidal search album with url-less tracks', () => {
  it('inserts only the tracks that have a url', async () => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(insertNext).mockResolvedValue(ok(undefined))
    const wrapper = await mountAt(TIDAL_SEARCH_PATH, ['tidal://1.flc', '', 'tidal://3.flc'])

    await chooseFromQueueMenu(wrapper.get('[data-testid="album-menu"]'), 'play-next')
    await flushPromises()

    expect(vi.mocked(insertNext).mock.calls).toEqual([[['tidal://1.flc', 'tidal://3.flc']]])
    useToastStore().dismiss()
    wrapper.unmount()
  })
})
