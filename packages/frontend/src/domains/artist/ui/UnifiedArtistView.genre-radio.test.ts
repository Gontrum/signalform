import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { clearArtistImageCache } from '@/domains/enrichment/shell/useArtistImage'
import { getArtistByName, getArtistTopAlbums, getArtistTopTracks } from '@/platform/api/artistApi'
import { getArtistEnrichment, getSimilarArtists } from '@/platform/api/enrichmentApi'
import { getArtistHeroImage } from '@/platform/api/heroImageApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import UnifiedArtistView from './UnifiedArtistView.vue'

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

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addTrackListToQueue: vi.fn(),
}))

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return mockPlaybackApiModule()
})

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

const notFound = { type: 'NOT_FOUND', message: 'Not found' } as const

const TAG = '[data-testid="genre-tag-radio-button"]'
const ERROR = '[data-testid="genre-radio-error"]'

describe('UnifiedArtistView — genre radio without a connection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearArtistImageCache()
    setupTestEnv()
    vi.mocked(getArtistByName).mockResolvedValue(ok({ localAlbums: [], tidalAlbums: [] }))
    vi.mocked(getArtistTopTracks).mockResolvedValue(err(notFound))
    vi.mocked(getArtistTopAlbums).mockResolvedValue(err(notFound))
    vi.mocked(getArtistEnrichment).mockResolvedValue(
      ok({ name: 'Radiohead', listeners: 1, playcount: 1, tags: ['rock'], bio: '' }),
    )
    vi.mocked(getSimilarArtists).mockResolvedValue(err(notFound))
    vi.mocked(getArtistHeroImage).mockResolvedValue(ok(null))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the inline error and releases the tag when the request is rejected', async () => {
    const router = await createTestRouter(
      [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
      '/artist/unified?name=Radiohead',
    )
    const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
    await flushPromises()
    const request = Promise.withResolvers<Response>()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => request.promise),
    )

    await wrapper.get(TAG).trigger('click')
    expect(wrapper.get(TAG).text()).toBe('…')
    expect(wrapper.get(TAG).attributes('disabled')).toBeDefined()
    request.reject(new TypeError('Failed to fetch'))
    await flushPromises()

    expect(wrapper.get(ERROR).text()).toBe('Could not start radio')
    expect(wrapper.get(TAG).text()).toBe('rock')
    expect(wrapper.get(TAG).attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
})
