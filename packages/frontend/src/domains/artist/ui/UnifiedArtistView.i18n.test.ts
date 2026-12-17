/**
 * UnifiedArtistView — translated labels, headings and stats.
 *
 * Own file because UnifiedArtistView.test.ts is already 40 KB.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import UnifiedArtistView from './UnifiedArtistView.vue'
import type { ArtistByNameResponse } from '@/platform/api/artistApi'
import { getArtistHeroImage } from '@/platform/api/heroImageApi'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import { clearArtistImageCache } from '@/domains/enrichment/shell/useArtistImage'
import type { ArtistEnrichment } from '@/domains/enrichment/core/types'
import type { Language } from '@/types/i18n'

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

import {
  getArtistByName,
  getArtistTidalReleases,
  getArtistTopAlbums,
  getArtistTopTracks,
} from '@/platform/api/artistApi'
import { getArtistEnrichment, getSimilarArtists } from '@/platform/api/enrichmentApi'
import { resolveAlbum } from '@/platform/api/tidalAlbumsApi'

const artistResponse: ArtistByNameResponse = {
  localAlbums: [
    {
      id: '42',
      albumId: '42',
      title: 'OK Computer',
      artist: 'Radiohead',
      source: 'local',
      coverArtUrl: 'http://localhost:9000/music/42/cover.jpg',
    },
  ],
  tidalAlbums: [],
}

const topTracks = {
  artist: 'Radiohead',
  tracks: [
    {
      id: '1',
      title: 'Paranoid Android',
      artist: 'Radiohead',
      album: 'OK Computer',
      url: 'file:///paranoid-android.flac',
      source: 'local' as const,
      playcount: 1000,
      listeners: 500,
      rank: 1,
    },
    {
      id: '2',
      title: 'Karma Police',
      artist: 'Radiohead',
      album: 'OK Computer',
      url: 'file:///karma-police.flac',
      source: 'local' as const,
      playcount: 900,
      listeners: 400,
      rank: 2,
    },
  ],
}

const mountView = async (language: Language): Promise<VueWrapper> => {
  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)

  const router = await createTestRouter(
    [
      { path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView },
      { path: '/album/:albumId', name: 'album-detail', component: { template: '<div />' } },
    ],
    '/artist/unified?name=Radiohead',
  )
  const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const labelsOf = (wrapper: VueWrapper, testId: string): readonly (string | undefined)[] =>
  wrapper.findAll(`[data-testid="${testId}"]`).map((button) => button.attributes('aria-label'))

const addLabels = (wrapper: VueWrapper): readonly (string | undefined)[] =>
  labelsOf(wrapper, 'track-row-menu')

const playNames = (wrapper: VueWrapper): readonly string[] =>
  wrapper
    .findAll('[data-testid="track-row-play"]')
    .map((row) =>
      ['action', 'number', 'title', 'subline']
        .map((part) => row.get(`[data-testid="track-row-${part}"]`).text())
        .join(' '),
    )

describe('UnifiedArtistView – top track labels', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearArtistImageCache()

    vi.mocked(getArtistByName).mockResolvedValue({ ok: true, value: artistResponse })
    vi.mocked(getArtistTopTracks).mockResolvedValue({ ok: true, value: topTracks })
    vi.mocked(getArtistTopAlbums).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No top albums' },
    })
    vi.mocked(getArtistEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
    vi.mocked(getSimilarArtists).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No similar artists' },
    })
    vi.mocked(getArtistHeroImage).mockResolvedValue({ ok: true, value: null })
    vi.mocked(resolveAlbum).mockResolvedValue({ ok: true, value: { albumId: null } })
  })

  it('names each track in the English label', async () => {
    const wrapper = await mountView('en')

    expect(addLabels(wrapper)).toEqual([
      'More options for Paranoid Android',
      'More options for Karma Police',
    ])
  })

  it('names each track in the German label', async () => {
    const wrapper = await mountView('de')

    // A hard-coded literal here would keep saying "Add … to queue" in German.
    expect(addLabels(wrapper)).toEqual([
      'Weitere Optionen für Paranoid Android',
      'Weitere Optionen für Karma Police',
    ])
  })

  it.each([
    { language: 'en', action: 'Play' },
    { language: 'de', action: 'Abspielen' },
  ] as const)('names action, rank, title and album of a row in $language', async (expected) => {
    const wrapper = await mountView(expected.language)

    expect(playNames(wrapper)).toEqual([
      `${expected.action} 1 Paranoid Android OK Computer`,
      `${expected.action} 2 Karma Police OK Computer`,
    ])
  })
})

const tidalAlbum = {
  id: 'tidal-1',
  title: 'In Rainbows',
  artist: 'Radiohead',
  source: 'tidal' as const,
  coverArtUrl: 'https://resources.tidal.com/images/in-rainbows.jpg',
  trackUrls: ['tidal://1.flc'],
}

describe('UnifiedArtistView – album section headings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearArtistImageCache()

    vi.mocked(getArtistByName).mockResolvedValue({
      ok: true,
      value: { ...artistResponse, tidalAlbums: [tidalAlbum] },
    })
    vi.mocked(getArtistTopTracks).mockResolvedValue({ ok: true, value: topTracks })
    vi.mocked(getArtistTopAlbums).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No top albums' },
    })
    vi.mocked(getArtistEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
    vi.mocked(getSimilarArtists).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No similar artists' },
    })
    vi.mocked(getArtistHeroImage).mockResolvedValue({ ok: true, value: null })
    vi.mocked(resolveAlbum).mockResolvedValue({ ok: true, value: { albumId: null } })
  })

  const headingOf = (wrapper: VueWrapper, testId: string): string =>
    wrapper.find(`[data-testid="${testId}"] h2`).text()

  it('heads the Tidal section in English', async () => {
    expect(headingOf(await mountView('en'), 'tidal-section')).toBe('On Tidal')
  })

  // "Tidal" is the product name and survives; only the preposition is translated.
  it('heads the Tidal section in German while keeping the product name', async () => {
    expect(headingOf(await mountView('de'), 'tidal-section')).toBe('Bei Tidal')
  })

  it('heads the local section in English', async () => {
    expect(headingOf(await mountView('en'), 'local-section')).toBe('In your library')
  })

  it('heads the local section in German', async () => {
    expect(headingOf(await mountView('de'), 'local-section')).toBe('In deiner Bibliothek')
  })

  it.each(['en', 'de'] as const)('heads singles and compilations in %s', async (language) => {
    vi.mocked(getArtistTidalReleases).mockResolvedValueOnce({
      ok: true,
      value: {
        singles: [{ ...tidalAlbum, id: 'single-1' }],
        compilations: [{ ...tidalAlbum, id: 'compilation-1' }],
      },
    })
    const wrapper = await mountView(language)

    expect(headingOf(wrapper, 'tidal-singles-section')).toBe('Singles & EPs')
    expect(headingOf(wrapper, 'tidal-compilations-section')).toBe('Compilations')
  })
})

// The language arrives from the server config after the view is set up, so
// these cases mount in English and switch afterwards.
const switchTo = async (language: Language): Promise<void> => {
  useI18nStore().setLanguage(language)
  await nextTick()
}

const statsOf = (wrapper: VueWrapper): string =>
  wrapper.find('[data-testid="enrichment-stats"]').text()

const enrichmentWith = (listeners: number, playcount: number): ArtistEnrichment => ({
  name: 'Radiohead',
  listeners,
  playcount,
  tags: [],
  bio: '',
})

describe('UnifiedArtistView — listener stat line in both languages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearArtistImageCache()

    vi.mocked(getArtistByName).mockResolvedValue({ ok: true, value: artistResponse })
    vi.mocked(getArtistTopTracks).mockResolvedValue({ ok: true, value: topTracks })
    vi.mocked(getArtistTopAlbums).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No top albums' },
    })
    vi.mocked(getSimilarArtists).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No similar artists' },
    })
    vi.mocked(getArtistHeroImage).mockResolvedValue({ ok: true, value: null })
    vi.mocked(resolveAlbum).mockResolvedValue({ ok: true, value: { albumId: null } })
  })

  const mountWithStats = async (listeners: number, playcount: number): Promise<VueWrapper> => {
    vi.mocked(getArtistEnrichment).mockResolvedValue({
      ok: true,
      value: enrichmentWith(listeners, playcount),
    })
    const wrapper = await mountView('en')
    await flushPromises()
    return wrapper
  }

  it('names listeners and plays in the plural in both languages', async () => {
    const wrapper = await mountWithStats(42, 7)
    expect(statsOf(wrapper)).toBe('42 listeners · 7 plays')

    await switchTo('de')

    expect(statsOf(wrapper)).toBe('42 Hörer · 7 Wiedergaben')
  })

  // The catalog has no plural rules, so the count picks the key: English needs
  // "1 listener", German needs "1 Wiedergabe" against "7 Wiedergaben".
  it('names a single listener and a single play in both languages', async () => {
    const wrapper = await mountWithStats(1, 1)
    expect(statsOf(wrapper)).toBe('1 listener · 1 play')

    await switchTo('de')

    expect(statsOf(wrapper)).toBe('1 Hörer · 1 Wiedergabe')
  })

  // A well-known artist is where the digits become readable at all, and where a
  // host-formatted number shows up as 1,234,567 in an otherwise German line.
  it('groups the digits the way each language groups them', async () => {
    const wrapper = await mountWithStats(1234567, 7654321)
    expect(statsOf(wrapper)).toBe('1,234,567 listeners · 7,654,321 plays')

    await switchTo('de')

    expect(statsOf(wrapper)).toBe('1.234.567 Hörer · 7.654.321 Wiedergaben')
  })
})
