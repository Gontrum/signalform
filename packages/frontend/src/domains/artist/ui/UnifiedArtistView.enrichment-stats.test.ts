import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import UnifiedArtistView from './UnifiedArtistView.vue'
import type { ArtistEnrichment } from '@/platform/api/enrichmentApi'
import { getArtistHeroImage } from '@/platform/api/heroImageApi'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import { clearArtistImageCache } from '@/domains/enrichment/shell/useArtistImage'

vi.mock('@/platform/api/artistApi', () => ({
  getArtistDetail: vi.fn(),
  getArtistByName: vi.fn(),
  getArtistTidalReleases: vi.fn(async () => ({
    ok: true,
    value: { singles: [], compilations: [] },
  })),
  getArtistTopTracks: vi.fn(),
  getArtistTopAlbums: vi.fn(),
  startArtistRadio: vi.fn(),
}))

vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn(),
  searchTags: vi.fn(),
}))

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addTrackListToQueue: vi.fn(),
}))

vi.mock('@/platform/api/playbackApi', () => ({
  insertAndPlay: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  getVolume: vi.fn().mockResolvedValue({ ok: true, value: 50 }),
  getPlaybackStatus: vi.fn().mockResolvedValue({
    ok: true,
    value: { status: 'stopped', currentTime: 0, queuePreview: [] },
  }),
}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  return {
    ...actual,
    getArtistEnrichment: vi.fn(),
    getSimilarArtists: vi.fn(),
  }
})

vi.mock('@/platform/api/heroImageApi', () => ({
  getArtistHeroImage: vi.fn(),
}))

vi.mock('@/platform/api/tidalAlbumsApi', () => ({
  resolveAlbum: vi.fn(),
}))

const makeEnrichment = (overrides: Partial<ArtistEnrichment> = {}): ArtistEnrichment => ({
  name: 'Radiohead',
  listeners: 0,
  playcount: 0,
  tags: ['alternative rock', 'art rock'],
  bio: 'Radiohead are an English rock band.',
  ...overrides,
})

describe('UnifiedArtistView — enrichment stats without counts', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
    clearArtistImageCache()

    const { getSimilarArtists } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getSimilarArtists).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No similar artists' },
    })
    vi.mocked(getArtistHeroImage).mockResolvedValue({ ok: true, value: null })

    const { getArtistByName, getArtistTopTracks, getArtistTopAlbums } =
      await import('@/platform/api/artistApi')
    vi.mocked(getArtistByName).mockResolvedValue({
      ok: true,
      value: { localAlbums: [], tidalAlbums: [] },
    })
    vi.mocked(getArtistTopTracks).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No top tracks' },
    })
    vi.mocked(getArtistTopAlbums).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No top albums' },
    })
  })

  const mountWithEnrichment = async (
    enrichment: ArtistEnrichment,
  ): Promise<ReturnType<typeof mount>> => {
    const { getArtistEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getArtistEnrichment).mockResolvedValue({ ok: true, value: enrichment })
    const router = await createTestRouter(
      [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
      '/artist/unified?name=Radiohead',
    )
    const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
    await flushPromises()
    return wrapper
  }

  it('omits the stats line when listeners and playcount are both 0, keeping bio and tags', async () => {
    const wrapper = await mountWithEnrichment(makeEnrichment())

    expect(wrapper.find('[data-testid="enrichment-stats"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="enrichment-bio"]').text()).toBe(
      'Radiohead are an English rock band.',
    )
    expect(wrapper.find('[data-testid="enrichment-tags"]').text()).toContain('alternative rock')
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
