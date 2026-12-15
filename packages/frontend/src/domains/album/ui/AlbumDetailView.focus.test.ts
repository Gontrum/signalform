import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok, type Result } from '@signalform/shared'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import { getAlbumDetail } from '@/platform/api/albumApi'
import { getAlbumEnrichment, type AlbumEnrichment } from '@/platform/api/enrichmentApi'
import AlbumDetailView from './AlbumDetailView.vue'

vi.mock('@/platform/api/albumApi', () => ({ getAlbumDetail: vi.fn() }))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/platform/api/enrichmentApi')>()),
  getAlbumEnrichment: vi.fn(),
}))

type AlbumResult = Awaited<ReturnType<typeof getAlbumDetail>>
type EnrichmentResult = Awaited<ReturnType<typeof getAlbumEnrichment>>

const album: AlbumResult = ok({
  id: '42',
  title: 'Dark Side of the Moon',
  artist: 'Pink Floyd',
  releaseYear: 1973,
  coverArtUrl: null,
  tracks: [],
})

const enrichment: Result<AlbumEnrichment, never> = ok({
  name: 'Dark Side of the Moon',
  listeners: 10,
  playcount: 20,
  tags: [],
  wiki: 'A classic.',
})

enableAutoUnmount(afterEach)

const mountAlbum = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [{ path: '/album/:albumId', name: 'album-detail', component: AlbumDetailView }],
    '/album/42',
  )
  return mount(AlbumDetailView, { attachTo: document.body, global: { plugins: [router] } })
}

describe('AlbumDetailView — focus on entry', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(getAlbumDetail).mockReset().mockResolvedValue(album)
    vi.mocked(getAlbumEnrichment)
      .mockReset()
      .mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' }))
  })

  it('focuses the title while loading, and the same title then names the album', async () => {
    const detail = createDeferred<AlbumResult>()
    vi.mocked(getAlbumDetail).mockReturnValue(detail.promise)
    const wrapper = await mountAlbum()

    expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.find('h1').element)

    detail.resolve(album)
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.find('h1').element)
    expect(document.activeElement?.textContent.trim()).toBe('Dark Side of the Moon')
  })

  it('keeps the title focused when the album cannot be loaded', async () => {
    vi.mocked(getAlbumDetail).mockResolvedValue(err({ type: 'NOT_FOUND', message: 'gone' }))
    const wrapper = await mountAlbum()
    await flushPromises()

    expect(wrapper.find('[data-testid="error-not-found"]').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.find('h1').element)
  })

  it('leaves the focus alone when the album and its enrichment arrive later', async () => {
    const detail = createDeferred<AlbumResult>()
    const details = createDeferred<EnrichmentResult>()
    vi.mocked(getAlbumDetail).mockReturnValue(detail.promise)
    vi.mocked(getAlbumEnrichment).mockReturnValue(details.promise)
    const wrapper = await mountAlbum()
    const back = wrapper.find<HTMLElement>('[data-testid="page-header-back"]').element
    back.focus()

    detail.resolve(album)
    await flushPromises()
    expect(wrapper.find('[data-testid="album-detail-content"]').exists()).toBe(true)
    expect(document.activeElement).toBe(back)

    details.resolve(enrichment)
    await flushPromises()
    expect(wrapper.text()).toContain('A classic.')
    expect(document.activeElement).toBe(back)
  })
})
