import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { useToastStore } from '@/app/toastStore'
import {
  addToQueueOutcomes,
  chooseFromQueueMenu,
  createTestRouter,
  playNextOutcomes,
  setupTestEnv,
} from '@/test-utils'
import { getArtistByName, getArtistTopAlbums, getArtistTopTracks } from '@/platform/api/artistApi'
import { addToQueue, addTrackListToQueue, insertNext } from '@/platform/api/queueApi'
import UnifiedArtistView from './UnifiedArtistView.vue'

vi.mock('@/platform/api/artistApi', () => ({
  getArtistByName: vi.fn(),
  getArtistTidalReleases: vi.fn(async () => ({
    ok: true,
    value: { singles: [], compilations: [] },
  })),
  getArtistTopTracks: vi.fn(),
  getArtistTopAlbums: vi.fn(),
  startArtistRadio: vi.fn(),
}))

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return mockPlaybackApiModule()
})

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addTrackListToQueue: vi.fn(),
  insertNext: vi.fn(),
}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  const { err } = await import('@signalform/shared')
  const missing = err({ type: 'NOT_FOUND', message: 'none' })
  return {
    ...actual,
    getArtistEnrichment: vi.fn().mockResolvedValue(missing),
    getSimilarArtists: vi.fn().mockResolvedValue(missing),
  }
})

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

const TRACK_URL = 'file:///karma-police.flac'

const callers = [
  {
    name: 'top track',
    testid: 'track-row-menu',
    request: addToQueue,
    argument: TRACK_URL,
    item: 'add-to-end',
    outcomes: addToQueueOutcomes,
  },
  {
    name: 'top track to play next',
    testid: 'track-row-menu',
    request: insertNext,
    argument: [TRACK_URL],
    item: 'play-next',
    outcomes: playNextOutcomes,
  },
  {
    name: 'list of all top tracks',
    testid: 'top-tracks-add-all-button',
    request: addTrackListToQueue,
    argument: [TRACK_URL],
    item: undefined,
    outcomes: addToQueueOutcomes,
  },
] as const

const mountArtist = async (): Promise<VueWrapper> => {
  vi.mocked(getArtistByName).mockResolvedValue(ok({ localAlbums: [], tidalAlbums: [] }))
  vi.mocked(getArtistTopAlbums).mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' }))
  vi.mocked(getArtistTopTracks).mockResolvedValue(
    ok({
      artist: 'Radiohead',
      tracks: [
        {
          id: '1',
          title: 'Karma Police',
          artist: 'Radiohead',
          album: 'OK Computer',
          url: TRACK_URL,
          source: 'local',
          playcount: 900,
          listeners: 400,
          rank: 1,
        },
      ],
    }),
  )
  const router = await createTestRouter(
    [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
    '/artist/unified?name=Radiohead',
  )
  const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe.each(callers)(
  'artist page — toast after adding a $name',
  ({ testid, request, argument, item, outcomes }) => {
    beforeEach(() => {
      vi.clearAllMocks()
    })

    it.each(outcomes)('$language: "$message"', async (outcome) => {
      setupTestEnv().setLanguage(outcome.language)
      vi.mocked(request).mockResolvedValue(outcome.result)
      const wrapper = await mountArtist()
      expect(useToastStore().current).toBeUndefined()

      const button = wrapper.get(`[data-testid="${testid}"]`)
      await (item === undefined ? button.trigger('click') : chooseFromQueueMenu(button, item))
      await flushPromises()

      expect(request).toHaveBeenCalledExactlyOnceWith(argument)
      const { message, variant } = outcome
      expect(useToastStore().current).toMatchObject({ message, variant })
      useToastStore().dismiss()
      wrapper.unmount()
    })
  },
)
