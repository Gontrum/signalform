import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  enableAutoUnmount,
  flushPromises,
  mount,
  type DOMWrapper,
  type VueWrapper,
} from '@vue/test-utils'
import type { Router } from 'vue-router'
import { err, ok } from '@signalform/shared'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import { getArtistByName, getArtistTopAlbums, getArtistTopTracks } from '@/platform/api/artistApi'
import { getArtistEnrichment } from '@/platform/api/enrichmentApi'
import { getArtistHeroImage } from '@/platform/api/heroImageApi'
import { clearArtistImageCache } from '@/domains/enrichment/shell/useArtistImage'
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

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const { err } = await import('@signalform/shared')
  return {
    ...(await importOriginal<typeof import('@/platform/api/enrichmentApi')>()),
    getArtistEnrichment: vi.fn(),
    getSimilarArtists: vi.fn().mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' })),
  }
})

vi.mock('@/platform/api/heroImageApi', () => ({ getArtistHeroImage: vi.fn() }))

type ArtistResult = Awaited<ReturnType<typeof getArtistByName>>
type TopTracksResult = Awaited<ReturnType<typeof getArtistTopTracks>>

const artist: ArtistResult = ok({ localAlbums: [], tidalAlbums: [] })

const topTracks: TopTracksResult = ok({
  artist: 'Radiohead',
  tracks: [
    {
      id: '1',
      title: 'Creep',
      artist: 'Radiohead',
      album: 'Pablo Honey',
      url: 'file:///music/1.flac',
      source: 'local',
      playcount: 2,
      listeners: 1,
      rank: 1,
    },
  ],
})

const FOCUSABLE = 'a, button, input, select, textarea, summary, [tabindex], [contenteditable]'

const byId = (testId: string): string => `[data-testid="${testId}"]`

enableAutoUnmount(afterEach)

const mountArtist = async (): Promise<{
  readonly wrapper: VueWrapper
  readonly router: Router
}> => {
  const router = await createTestRouter(
    [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
    '/artist/unified?name=Radiohead',
  )
  const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

const backgroundsOf = (bars: readonly DOMWrapper<Element>[]): readonly string[] =>
  bars.flatMap((bar) => bar.classes().filter((name) => name.startsWith('bg-')))

const labelsIn = (wrapper: VueWrapper): readonly string[] =>
  wrapper
    .get(byId('unified-artist-skeleton'))
    .findAll(byId('skeleton-label'))
    .map((label) => label.text())

describe('UnifiedArtistView — skeleton', () => {
  beforeEach(() => {
    setupTestEnv()
    clearArtistImageCache()
    vi.mocked(getArtistHeroImage).mockReset().mockResolvedValue(ok(null))
    vi.mocked(getArtistByName)
      .mockReset()
      .mockReturnValue(new Promise(() => {}))
    vi.mocked(getArtistTopTracks)
      .mockReset()
      .mockReturnValue(new Promise(() => {}))
    vi.mocked(getArtistTopAlbums)
      .mockReset()
      .mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' }))
    vi.mocked(getArtistEnrichment)
      .mockReset()
      .mockReturnValue(new Promise(() => {}))
  })

  it.each([
    ['success', artist, 'artist-name'],
    [
      'a server error',
      err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' } as const),
      'error-state',
    ],
  ] as const)('gives way to the page on %s', async (_name, result, shown) => {
    const detail = createDeferred<ArtistResult>()
    vi.mocked(getArtistByName).mockReturnValue(detail.promise)
    const { wrapper } = await mountArtist()
    expect(wrapper.find(byId('unified-artist-skeleton')).exists()).toBe(true)
    expect(wrapper.find(byId(shown)).exists()).toBe(false)

    detail.resolve(result)
    await flushPromises()

    expect(wrapper.find(byId('loading-state')).exists()).toBe(false)
    expect(wrapper.find(byId('unified-artist-skeleton')).exists()).toBe(false)
    expect(wrapper.find(byId(shown)).exists()).toBe(true)
  })

  it('draws fifteen rows without badge or duration, and album tiles', async () => {
    const area = (await mountArtist()).wrapper.get(byId('loading-state'))

    expect(area.findAll(byId('skeleton-row'))).toHaveLength(15)
    expect(area.find(byId('skeleton-badge')).exists()).toBe(false)
    expect(area.find(byId('skeleton-duration')).exists()).toBe(false)
    expect(area.findAll(`${byId('skeleton-tile')} ${byId('skeleton-cover')}`)).toHaveLength(12)
  })

  it.each([
    ['en', 'Loading…'],
    ['de', 'Wird geladen…'],
  ] as const)('announces the loading exactly once in %s', async (language, text) => {
    setupTestEnv().setLanguage(language)
    const { wrapper } = await mountArtist()

    expect(wrapper.findAll('[role="status"]').map((status) => status.text())).toEqual([text])
  })

  it('hides its shapes from screen readers and offers nothing to focus', async () => {
    const { wrapper } = await mountArtist()

    expect(
      wrapper.get(byId('unified-artist-skeleton')).element.closest('[aria-hidden="true"]'),
    ).not.toBeNull()
    expect(wrapper.get(byId('loading-state')).findAll(FOCUSABLE)).toHaveLength(0)
  })

  it('sizes its bars by the artist name and the labels of the current language', async () => {
    const i18nStore = setupTestEnv()
    const { wrapper } = await mountArtist()

    expect(labelsIn(wrapper)).toEqual([
      'Radiohead',
      'Artist Radio',
      'Sort',
      'Year',
      'Popular',
      'A-Z',
    ])
    expect(
      wrapper
        .findAll(byId('skeleton-label'))
        .every((label) => label.classes().includes('invisible')),
    ).toBe(true)

    i18nStore.setLanguage('de')
    await flushPromises()

    expect(labelsIn(wrapper)).toEqual([
      'Radiohead',
      'Künstler-Radio',
      'Sortieren',
      'Jahr',
      'Beliebtheit',
      'A-Z',
    ])
  })

  it('returns with the new name when the artist in the query changes', async () => {
    vi.mocked(getArtistByName).mockResolvedValueOnce(artist)
    const { wrapper, router } = await mountArtist()
    expect(wrapper.find(byId('unified-artist-skeleton')).exists()).toBe(false)

    await router.push('/artist/unified?name=Portishead')
    await flushPromises()

    expect(wrapper.get(byId('skeleton-artist-name')).text()).toBe('Portishead')
    expect(wrapper.find(byId('artist-name')).exists()).toBe(false)
  })

  it('starts at the top for another artist, but not when the artist arrives', async () => {
    const detail = createDeferred<ArtistResult>()
    vi.mocked(getArtistByName).mockReturnValueOnce(detail.promise)
    const { wrapper, router } = await mountArtist()
    const scroller = wrapper.get(byId('unified-artist-view')).element
    scroller.scrollTo({ top: 600 })

    detail.resolve(artist)
    await flushPromises()
    expect(scroller.scrollTop).toBe(600)

    await router.push('/artist/unified?name=Portishead')
    await flushPromises()
    expect(scroller.scrollTop).toBe(0)
  })

  it.each([
    ['a known', 'https://images.test/radiohead.jpg', true],
    ['no', null, false],
  ] as const)('with %s hero image draws the hero of that state', async (_name, url, hasImage) => {
    vi.mocked(getArtistHeroImage).mockResolvedValue(ok(url))
    const { wrapper } = await mountArtist()

    const hero = wrapper.get(byId('skeleton-hero'))
    expect((hero.attributes('style') ?? '').includes('https://images.test/radiohead.jpg')).toBe(
      hasImage,
    )
    expect(hero.find('.p-6').exists()).toBe(hasImage)
    expect(hero.get(byId('skeleton-button')).classes().includes('rounded-full')).toBe(hasImage)
    expect(hero.get(byId('skeleton-artist-name')).text()).toBe('Radiohead')
  })

  it.each([
    ['a known', 'https://images.test/radiohead.jpg', 'bg-white/20'],
    ['no', null, 'bg-surface-sunken'],
  ] as const)(
    'with %s hero image colours only the placeholders inside the hero for it',
    async (_name, url, background) => {
      const detail = createDeferred<ArtistResult>()
      vi.mocked(getArtistByName).mockReturnValue(detail.promise)
      vi.mocked(getArtistHeroImage).mockResolvedValue(ok(url))
      const { wrapper } = await mountArtist()

      const hero = wrapper.get(byId('skeleton-hero'))
      const inHero = hero.findAll('.animate-pulse')
      const below = wrapper
        .get(byId('unified-artist-skeleton'))
        .findAll('.animate-pulse')
        .filter((bar) => !hero.element.contains(bar.element))
      expect(backgroundsOf(inHero)).toEqual(Array.from({ length: 5 }, () => background))
      expect(below.length).toBeGreaterThan(0)
      expect(backgroundsOf(below)).toEqual(below.map(() => 'bg-surface-sunken'))

      detail.resolve(artist)
      await flushPromises()

      const bio = wrapper.get(byId('enrichment-skeleton')).findAll('.animate-pulse')
      const rows = wrapper.get(byId('top-tracks-loading')).findAll('.animate-pulse')
      expect(backgroundsOf(bio)).toEqual(Array.from({ length: 3 }, () => background))
      expect(backgroundsOf(rows)).toEqual(Array.from({ length: 45 }, () => 'bg-surface-sunken'))
    },
  )

  it('draws as many rows as it requests top tracks', async () => {
    vi.mocked(getArtistByName).mockResolvedValue(artist)
    const { wrapper } = await mountArtist()

    const rows = wrapper.get(byId('top-tracks-loading')).findAll(byId('skeleton-row'))
    expect(vi.mocked(getArtistTopTracks).mock.calls).toEqual([['Radiohead', rows.length]])
  })

  it('holds the place of fifteen top tracks, silently, until they arrive', async () => {
    const tracks = createDeferred<TopTracksResult>()
    vi.mocked(getArtistByName).mockResolvedValue(artist)
    vi.mocked(getArtistTopTracks).mockReturnValue(tracks.promise)
    const { wrapper } = await mountArtist()

    const placeholder = wrapper.get(byId('top-tracks-loading'))
    expect(placeholder.findAll(byId('skeleton-row'))).toHaveLength(15)
    expect(placeholder.attributes('aria-hidden')).toBe('true')
    expect(wrapper.get(byId('enrichment-skeleton')).attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)

    tracks.resolve(topTracks)
    await flushPromises()

    expect(wrapper.find(byId('top-tracks-loading')).exists()).toBe(false)
    expect(wrapper.find(byId('skeleton-row')).exists()).toBe(false)
    expect(wrapper.findAll(byId('track-row'))).toHaveLength(1)
  })
})
