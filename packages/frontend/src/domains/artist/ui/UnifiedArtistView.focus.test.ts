import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { Router } from 'vue-router'
import { err, ok } from '@signalform/shared'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import { getArtistByName } from '@/platform/api/artistApi'
import { getArtistEnrichment, getSimilarArtists } from '@/platform/api/enrichmentApi'
import UnifiedArtistView from './UnifiedArtistView.vue'

vi.mock('@/platform/api/artistApi', async () => {
  const { err } = await import('@signalform/shared')
  const missing = err({ type: 'NOT_FOUND', message: 'none' })
  return {
    getArtistByName: vi.fn(),
    getArtistTidalReleases: vi.fn(async () => ({
      ok: true,
      value: { singles: [], compilations: [] },
    })),
    getArtistTopTracks: vi.fn().mockResolvedValue(missing),
    getArtistTopAlbums: vi.fn().mockResolvedValue(missing),
    startArtistRadio: vi.fn(),
  }
})

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/platform/api/enrichmentApi')>()),
  getArtistEnrichment: vi.fn(),
  getSimilarArtists: vi.fn(),
}))

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

type ArtistResult = Awaited<ReturnType<typeof getArtistByName>>
type EnrichmentResult = Awaited<ReturnType<typeof getArtistEnrichment>>

const emptyArtist: ArtistResult = ok({ localAlbums: [], tidalAlbums: [] })

const enrichmentOf = (name: string): EnrichmentResult =>
  ok({ name, listeners: 10, playcount: 20, tags: [], bio: `Bio of ${name}` })

enableAutoUnmount(afterEach)

const mountArtist = async (): Promise<{
  readonly wrapper: VueWrapper
  readonly router: Router
}> => {
  const router = await createTestRouter(
    [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
    '/artist/unified?name=Radiohead',
  )
  const wrapper = mount(UnifiedArtistView, {
    attachTo: document.body,
    global: { plugins: [router] },
  })
  return { wrapper, router }
}

const headerTitle = (wrapper: VueWrapper): Element =>
  wrapper.find('[data-testid="page-header"] h1').element

describe('UnifiedArtistView — focus on entry', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(getArtistByName).mockReset().mockResolvedValue(emptyArtist)
    vi.mocked(getArtistEnrichment).mockReset().mockResolvedValue(enrichmentOf('Radiohead'))
    vi.mocked(getSimilarArtists)
      .mockReset()
      .mockResolvedValue(ok([{ name: 'Portishead', match: 0.9, url: '' }]))
  })

  it('focuses the header title, which names the artist while still loading', async () => {
    vi.mocked(getArtistByName).mockReturnValue(createDeferred<ArtistResult>().promise)
    const { wrapper } = await mountArtist()

    expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(true)
    expect(document.activeElement).toBe(headerTitle(wrapper))
    expect(document.activeElement?.textContent.trim()).toBe('Radiohead')
  })

  it('keeps the title focused when the artist cannot be loaded', async () => {
    vi.mocked(getArtistByName).mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 500, message: 'down' }),
    )
    const { wrapper } = await mountArtist()
    await flushPromises()

    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(true)
    expect(document.activeElement).toBe(headerTitle(wrapper))
  })

  it('focuses the title again for a similar artist, once it names the new one', async () => {
    const { wrapper } = await mountArtist()
    await flushPromises()
    const title = headerTitle(wrapper)
    const card = wrapper.find<HTMLElement>('[data-testid="similar-artist-card"]')
    card.element.focus()
    expect(document.activeElement).toBe(card.element)
    const onFocus = vi.fn<(name: string | undefined) => void>()
    title.addEventListener('focus', () => onFocus(title.textContent?.trim()))

    await card.trigger('click')
    await flushPromises()

    expect(onFocus.mock.calls).toEqual([['Portishead']])
    expect(document.activeElement).toBe(title)
  })

  it('leaves the focus alone when the artist and its enrichment arrive later', async () => {
    const artist = createDeferred<ArtistResult>()
    const details = createDeferred<EnrichmentResult>()
    vi.mocked(getArtistByName).mockReturnValueOnce(artist.promise)
    vi.mocked(getArtistEnrichment).mockReturnValue(details.promise)
    const { wrapper } = await mountArtist()
    const back = wrapper.find<HTMLElement>('[data-testid="page-header-back"]').element
    back.focus()

    artist.resolve(emptyArtist)
    await flushPromises()
    expect(wrapper.find('[data-testid="artist-name"]').exists()).toBe(true)
    expect(document.activeElement).toBe(back)

    details.resolve(enrichmentOf('Radiohead'))
    await flushPromises()
    expect(wrapper.text()).toContain('Bio of Radiohead')
    expect(wrapper.find('[data-testid="similar-artist-card"]').exists()).toBe(true)
    expect(document.activeElement).toBe(back)
  })
})
