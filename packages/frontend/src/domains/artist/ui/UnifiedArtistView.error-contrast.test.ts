import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { clearArtistImageCache } from '@/domains/enrichment/shell/useArtistImage'
import {
  getArtistByName,
  getArtistTopAlbums,
  getArtistTopTracks,
  startArtistRadio,
} from '@/platform/api/artistApi'
import { getArtistEnrichment, getSimilarArtists } from '@/platform/api/enrichmentApi'
import { startGenreRadio } from '@/platform/api/genreRadioApi'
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

const PHOTO_URL = 'https://example.org/photo.jpg'
const notFound = { type: 'NOT_FOUND', message: 'Not found' } as const

const mountView = async (photoUrl: string | null): Promise<VueWrapper> => {
  vi.mocked(getArtistHeroImage).mockResolvedValue(ok(photoUrl))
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

const errorColours = (wrapper: VueWrapper, selector: string): readonly string[] =>
  wrapper
    .get(selector)
    .classes()
    .filter((name) => /^(text|border)-error/.test(name))

describe('UnifiedArtistView — error text contrast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearArtistImageCache()
    setupTestEnv()
    vi.mocked(getArtistByName).mockResolvedValue(ok({ localAlbums: [], tidalAlbums: [] }))
    vi.mocked(getArtistTopTracks).mockResolvedValue(err(notFound))
    vi.mocked(getArtistTopAlbums).mockResolvedValue(err(notFound))
    vi.mocked(getArtistEnrichment).mockResolvedValue(
      ok({
        name: 'Radiohead',
        listeners: 5000000,
        playcount: 200000000,
        tags: ['rock', 'art rock'],
        bio: 'Radiohead are an English rock band.',
      }),
    )
    vi.mocked(getSimilarArtists).mockResolvedValue(err(notFound))
    vi.mocked(startArtistRadio).mockResolvedValue(err(notFound))
    vi.mocked(startGenreRadio).mockResolvedValue(null)
  })

  it('shows the load error in the dark error colour', async () => {
    vi.mocked(getArtistByName).mockResolvedValue(err(notFound))
    const wrapper = await mountView(null)

    expect(errorColours(wrapper, '[data-testid="error-state"] p')).toEqual(['text-error-content'])
  })

  it.each([
    {
      variant: 'dark without a photo',
      photoUrl: null,
      message: ['text-error-content'],
      tag: ['border-error', 'text-error-content'],
    },
    {
      variant: 'light on a photo',
      photoUrl: PHOTO_URL,
      message: ['text-error/70'],
      tag: ['border-error', 'text-error'],
    },
  ])('keeps failed radio starts $variant', async ({ photoUrl, message, tag }) => {
    const wrapper = await mountView(photoUrl)
    await wrapper.get('[data-testid="artist-radio-button"]').trigger('click')
    await wrapper.get('[data-testid="genre-tag-radio-button"]').trigger('click')
    await flushPromises()

    expect(errorColours(wrapper, '[data-testid="artist-radio-error"]')).toEqual(message)
    expect(errorColours(wrapper, '[data-testid="genre-radio-error"]')).toEqual(message)
    expect(errorColours(wrapper, '[data-testid="genre-tag-radio-button"]')).toEqual(tag)
  })
})
