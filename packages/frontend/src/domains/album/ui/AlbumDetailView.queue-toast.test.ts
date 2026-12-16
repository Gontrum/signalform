import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { useToastStore } from '@/app/toastStore'
import { addToQueueOutcomes, createTestRouter, setupTestEnv } from '@/test-utils'
import { getAlbumDetail } from '@/platform/api/albumApi'
import { addAlbumToQueue, addTidalSearchAlbumToQueue, addToQueue } from '@/platform/api/queueApi'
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
}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  const { err } = await import('@signalform/shared')
  return {
    ...actual,
    getAlbumEnrichment: vi.fn().mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' })),
  }
})

const callers = [
  {
    name: 'track',
    path: '/album/42',
    testid: 'track-row-add-to-queue',
    request: addToQueue,
  },
  {
    name: 'album',
    path: '/album/42',
    testid: 'add-album-to-queue-button',
    request: addAlbumToQueue,
  },
  {
    name: 'Tidal search album',
    path: '/tidal-search-album?title=Mezzanine&artist=Massive+Attack',
    testid: 'add-album-to-queue-button',
    request: addTidalSearchAlbumToQueue,
  },
] as const

const mountAt = async (path: string): Promise<VueWrapper> => {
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
  const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe.each(callers)('album page — toast after adding a $name', ({ path, testid, request }) => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each(addToQueueOutcomes)('$language: "$message"', async (outcome) => {
    setupTestEnv().setLanguage(outcome.language)
    vi.mocked(request).mockResolvedValue(outcome.result)
    const wrapper = await mountAt(path)
    expect(useToastStore().current).toBeUndefined()

    await wrapper.get(`[data-testid="${testid}"]`).trigger('click')
    await flushPromises()

    expect(request).toHaveBeenCalledTimes(1)
    const { message, variant } = outcome
    expect(useToastStore().current).toMatchObject({ message, variant })
    useToastStore().dismiss()
    wrapper.unmount()
  })
})
