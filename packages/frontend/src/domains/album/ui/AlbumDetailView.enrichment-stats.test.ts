import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AlbumDetailView from './AlbumDetailView.vue'
import type { AlbumDetailResponse } from '@/platform/api/albumApi'
import type { AlbumEnrichment } from '@/platform/api/enrichmentApi'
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

const makeEnrichment = (overrides: Partial<AlbumEnrichment> = {}): AlbumEnrichment => ({
  name: 'Dark Side of the Moon',
  listeners: 0,
  playcount: 0,
  tags: ['progressive rock', 'psychedelic'],
  wiki: 'A great album.',
  ...overrides,
})

describe('AlbumDetailView — enrichment stats without counts', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({ ok: true, value: albumDetail })
  })

  const mountWithEnrichment = async (
    enrichment: AlbumEnrichment,
  ): Promise<ReturnType<typeof mount>> => {
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumEnrichment).mockResolvedValue({ ok: true, value: enrichment })
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],
      '/album/42',
    )
    const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
    await flushPromises()
    return wrapper
  }

  it('omits the stats line when listeners and playcount are both 0, keeping wiki and tags', async () => {
    const wrapper = await mountWithEnrichment(makeEnrichment())

    expect(wrapper.find('[data-testid="enrichment-block"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="enrichment-stats"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="enrichment-wiki"]').text()).toBe('A great album.')
    expect(wrapper.find('[data-testid="enrichment-tags"]').text()).toContain('progressive rock')
  })

  it('renders the stats line when only listeners is positive', async () => {
    const wrapper = await mountWithEnrichment(makeEnrichment({ listeners: 1234 }))

    const stats = wrapper.find('[data-testid="enrichment-stats"]')
    expect(stats.exists()).toBe(true)
    expect(stats.text()).toContain('listeners')
  })

  it('renders the stats line when only playcount is positive', async () => {
    const wrapper = await mountWithEnrichment(makeEnrichment({ playcount: 5678 }))

    const stats = wrapper.find('[data-testid="enrichment-stats"]')
    expect(stats.exists()).toBe(true)
    expect(stats.text()).toContain('plays')
  })
})
