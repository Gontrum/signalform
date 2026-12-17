import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import UnifiedArtistView from './UnifiedArtistView.vue'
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

describe('UnifiedArtistView — placeholders under reduced motion', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
    clearArtistImageCache()

    const { getArtistEnrichment, getSimilarArtists } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getArtistEnrichment).mockReturnValue(new Promise(() => {}))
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
    vi.mocked(getArtistTopTracks).mockReturnValue(new Promise(() => {}))
    vi.mocked(getArtistTopAlbums).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No top albums' },
    })
  })

  it.each([
    ['enrichment-skeleton', 3],
    ['top-tracks-loading', 45],
  ])('gives every bar of %s the reduced-motion class while loading', async (testId, count) => {
    const router = await createTestRouter(
      [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
      '/artist/unified?name=Radiohead',
    )
    const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
    await flushPromises()

    const bars = wrapper.findAll(`[data-testid="${testId}"] .animate-pulse`)
    expect(bars.map((bar) => bar.classes().includes('motion-reduce:animate-none'))).toEqual(
      Array.from({ length: count }, () => true),
    )
  })
})
