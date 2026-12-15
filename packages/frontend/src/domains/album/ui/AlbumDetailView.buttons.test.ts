import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AlbumDetailView from './AlbumDetailView.vue'
import type { AlbumDetailResponse } from '@/platform/api/albumApi'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/platform/api/albumApi', () => ({
  getAlbumDetail: vi.fn(),
}))

vi.mock('@/platform/api/tidalAlbumsApi', () => ({
  getTidalAlbumTracks: vi.fn(),
  getTidalAlbumDetail: vi.fn(),
}))

vi.mock('@/platform/api/playbackApi', () => ({
  insertAndPlay: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  playAlbum: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  playTidalSearchAlbum: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  getVolume: vi.fn().mockResolvedValue({ ok: true, value: 50 }),
  getPlaybackStatus: vi.fn().mockResolvedValue({
    ok: true,
    value: { status: 'stopped', currentTime: 0, currentTrack: null },
  }),
}))

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  addAlbumToQueue: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  addTidalSearchAlbumToQueue: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  return {
    ...actual,
    getAlbumEnrichment: vi.fn(),
  }
})

const albumDetail: AlbumDetailResponse = {
  id: '42',
  title: 'Dark Side of the Moon',
  artist: 'Pink Floyd',
  releaseYear: 1973,
  coverArtUrl: 'http://localhost:9000/music/1/cover.jpg',
  tracks: [
    {
      id: '1',
      trackNumber: 1,
      title: 'Speak to Me',
      artist: 'Pink Floyd',
      duration: 68,
      url: 'file:///music/1.flac',
    },
  ],
}

describe('AlbumDetailView — button styles', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({ ok: true, value: albumDetail })
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
  })

  const mountView = async (): Promise<ReturnType<typeof mount>> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],
      '/album/42',
    )
    const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
    await flushPromises()
    return wrapper
  }

  it.each(['track-play-button', 'track-add-to-queue-button'])(
    'styles %s as a shared icon button without extra classes',
    async (testid) => {
      const wrapper = await mountView()

      expect(wrapper.get(`[data-testid="${testid}"]`).classes()).toEqual(
        ICON_BUTTON_CLASS.split(' '),
      )
    },
  )

  it('gives the artist link the minimum touch height', async () => {
    const wrapper = await mountView()

    expect(wrapper.get('[data-testid="artist-link-button"]').classes()).toContain('min-h-11')
  })

  it('tightens the track row gap on phones only', async () => {
    const wrapper = await mountView()

    const classes = wrapper.get('[data-testid="track-item"]').classes()
    expect(classes).toEqual(expect.arrayContaining(['gap-2', 'sm:gap-4']))
    expect(classes).not.toContain('gap-4')
  })

  it('fills only the play album button with the accent colour', async () => {
    const wrapper = await mountView()

    const filled = wrapper
      .findAll('button')
      .filter((button) => button.classes().includes('bg-accent-600'))
      .map((button) => button.attributes('data-testid'))
    expect(filled).toEqual(['play-album-button'])
  })
})
