import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { chooseFromQueueMenu, createTestRouter, setupTestEnv } from '@/test-utils'
import { getAlbumDetail } from '@/platform/api/albumApi'
import { getPlaybackStatus, insertAndPlay, pausePlayback } from '@/platform/api/playbackApi'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import AlbumDetailView from './AlbumDetailView.vue'

vi.mock('@/platform/api/albumApi', () => ({ getAlbumDetail: vi.fn() }))

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return { ...(await mockPlaybackApiModule()), pausePlayback: vi.fn(), resumePlayback: vi.fn() }
})

vi.mock('@/platform/api/queueApi', () => ({}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  const { err } = await import('@signalform/shared')
  return {
    ...actual,
    getAlbumEnrichment: vi.fn().mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' })),
  }
})

const urlOf = (trackNumber: number): string => `file:///music/${String(trackNumber)}.flac`

const mountAlbum = async (): Promise<VueWrapper> => {
  vi.mocked(getAlbumDetail).mockResolvedValue(
    ok({
      id: '42',
      title: 'Mezzanine',
      artist: 'Massive Attack',
      releaseYear: 1998,
      coverArtUrl: null,
      tracks: [1, 2, 3].map((trackNumber) => ({
        id: `id-${String(trackNumber)}`,
        trackNumber,
        title: `Title ${String(trackNumber)}`,
        artist: 'Massive Attack',
        duration: 60,
        url: urlOf(trackNumber),
      })),
    }),
  )
  const router = await createTestRouter(
    [{ path: '/album/:albumId', component: AlbumDetailView }],
    '/album/42',
  )
  const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const playOnly = async (wrapper: VueWrapper, index: number): Promise<void> => {
  await chooseFromQueueMenu(wrapper.findAll('[data-testid="track-row-menu"]')[index], 'play-only')
  await flushPromises()
}

describe('AlbumDetailView — "Play only this track"', () => {
  let wrapper: VueWrapper | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(getPlaybackStatus).mockResolvedValue(
      ok({ status: 'stopped', currentTime: 0, queuePreview: [] }),
    )
  })

  afterEach(() => {
    wrapper?.unmount()
  })

  it('sends only the url of that track', async () => {
    wrapper = await mountAlbum()

    await playOnly(wrapper, 1)

    expect(vi.mocked(insertAndPlay).mock.calls).toEqual([[[urlOf(2)]]])
    expect(usePlaybackStore().currentTrack?.title).toBe('Title 2')
  })

  it('starts the playing track afresh instead of pausing it', async () => {
    vi.mocked(getPlaybackStatus).mockResolvedValue(
      ok({
        status: 'playing',
        currentTime: 30,
        queuePreview: [],
        currentTrack: {
          id: '4711',
          title: 'From LMS',
          artist: 'Artist',
          album: 'Album',
          url: urlOf(2),
          source: 'local',
        },
      }),
    )
    wrapper = await mountAlbum()
    expect(wrapper.findAll('[aria-current="true"]')).toHaveLength(1)

    await playOnly(wrapper, 1)

    expect(vi.mocked(insertAndPlay).mock.calls).toEqual([[[urlOf(2)]]])
    expect(pausePlayback).not.toHaveBeenCalled()
  })

  it('sends nothing while another start is still loading', async () => {
    wrapper = await mountAlbum()
    usePlaybackStore().$patch({ isLoading: true })

    await playOnly(wrapper, 1)

    expect(insertAndPlay).not.toHaveBeenCalled()
  })
})
