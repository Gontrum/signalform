import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import UnifiedArtistView from './UnifiedArtistView.vue'
import { getArtistByName, getArtistTopAlbums, getArtistTopTracks } from '@/platform/api/artistApi'
import { getArtistEnrichment, getSimilarArtists } from '@/platform/api/enrichmentApi'
import { getArtistHeroImage } from '@/platform/api/heroImageApi'
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from '@/platform/ui/buttons'
import { chipClass } from '@/platform/ui/chips'
import { clearArtistImageCache } from '@/domains/enrichment/shell/useArtistImage'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/platform/api/artistApi', () => ({
  getArtistDetail: vi.fn(),
  getArtistByName: vi.fn(),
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

const tokens = (classes: string): readonly string[] => classes.split(' ')

const classesOf = (wrapper: VueWrapper, testid: string): readonly string[] =>
  wrapper.get(`[data-testid="${testid}"]`).classes()

const SORTS = ['year', 'popularity', 'title'] as const

const sortChipClasses = (wrapper: VueWrapper): readonly (readonly string[])[] =>
  SORTS.map((sort) => classesOf(wrapper, `artist-sort-${sort}`))

const expectedSortChipClasses = (
  selected: (typeof SORTS)[number],
): readonly (readonly string[])[] =>
  SORTS.map((sort) => chipClass(sort === selected).flatMap(tokens))

const mountView = async (photoUrl: string | null = null): Promise<VueWrapper> => {
  vi.mocked(getArtistHeroImage).mockResolvedValue({ ok: true, value: photoUrl })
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

describe('UnifiedArtistView — button styles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearArtistImageCache()
    setupTestEnv()
    vi.mocked(getArtistByName).mockResolvedValue({
      ok: true,
      value: {
        localAlbums: [
          { id: '42', albumId: '42', title: 'OK Computer', artist: 'Radiohead', source: 'local' },
        ],
        tidalAlbums: [],
      },
    })
    vi.mocked(getArtistTopTracks).mockResolvedValue({
      ok: true,
      value: {
        artist: 'Radiohead',
        tracks: [
          {
            id: '1',
            title: 'Karma Police',
            artist: 'Radiohead',
            album: 'OK Computer',
            url: 'file:///karma-police.flac',
            source: 'local',
            playcount: 900,
            listeners: 400,
            rank: 1,
          },
        ],
      },
    })
    vi.mocked(getArtistTopAlbums).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No top albums' },
    })
    vi.mocked(getArtistEnrichment).mockResolvedValue({
      ok: true,
      value: {
        name: 'Radiohead',
        listeners: 5000000,
        playcount: 200000000,
        tags: ['rock', 'art rock'],
        bio: 'Radiohead are an English rock band.',
      },
    })
    vi.mocked(getSimilarArtists).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No similar artists' },
    })
  })

  it('styles the radio button as primary with a white inner outline without a photo', async () => {
    const wrapper = await mountView()

    expect(classesOf(wrapper, 'artist-radio-button')).toEqual([
      ...tokens(BUTTON_PRIMARY_CLASS),
      'outline-white',
      '-outline-offset-4',
    ])
  })

  it('keeps the radio button a glass pill of touch height on a photo', async () => {
    const wrapper = await mountView(PHOTO_URL)

    const classes = classesOf(wrapper, 'artist-radio-button')
    expect(classes).toEqual(
      expect.arrayContaining([
        'min-h-11',
        'rounded-full',
        'bg-white/20',
        'outline-white',
        'disabled:cursor-not-allowed',
      ]),
    )
    expect(classes).not.toContain('bg-accent-600')
  })

  it.each([
    {
      variant: 'without a photo',
      photoUrl: null,
      own: '-outline-offset-2',
      other: 'outline-white',
    },
    {
      variant: 'on a photo',
      photoUrl: PHOTO_URL,
      own: 'outline-white',
      other: '-outline-offset-2',
    },
  ])('gives every genre tag the minimum touch size $variant', async ({ photoUrl, own, other }) => {
    const wrapper = await mountView(photoUrl)

    const tags = wrapper.findAll('[data-testid="genre-tag-radio-button"]')
    expect(tags).toHaveLength(2)
    tags.forEach((tag) => {
      expect(tag.classes()).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11', own]))
      expect(tag.classes()).not.toContain(other)
    })
  })

  it('styles the add-all button as secondary and keeps it from shrinking', async () => {
    const wrapper = await mountView()

    expect(classesOf(wrapper, 'top-tracks-add-all-button')).toEqual([
      ...tokens(BUTTON_SECONDARY_CLASS),
      'shrink-0',
    ])
  })

  it.each(['top-track-add-to-queue-button', 'top-track-play-button'])(
    'styles %s as a shared icon button without extra classes',
    async (testid) => {
      const wrapper = await mountView()

      const classes = classesOf(wrapper, testid)
      expect(classes).toEqual(tokens(ICON_BUTTON_CLASS))
      expect(classes).not.toContain('bg-neutral-900')
    },
  )

  it('tightens the top track row gap on phones only', async () => {
    const wrapper = await mountView()

    const classes = classesOf(wrapper, 'top-track-item')
    expect(classes).toEqual(expect.arrayContaining(['gap-2', 'sm:gap-3']))
    expect(classes).not.toContain('gap-3')
  })

  it('shows year as the selected sort chip initially', async () => {
    const wrapper = await mountView()

    expect(sortChipClasses(wrapper)).toEqual(expectedSortChipClasses('year'))
  })

  it.each(['popularity', 'title'] as const)(
    'moves the selected sort chip to %s on click and back to year',
    async (sort) => {
      const wrapper = await mountView()

      await wrapper.get(`[data-testid="artist-sort-${sort}"]`).trigger('click')
      expect(sortChipClasses(wrapper)).toEqual(expectedSortChipClasses(sort))

      await wrapper.get('[data-testid="artist-sort-year"]').trigger('click')
      expect(sortChipClasses(wrapper)).toEqual(expectedSortChipClasses('year'))
    },
  )

  it('fills only the radio button with the accent colour without a photo', async () => {
    const wrapper = await mountView()

    const filled = wrapper
      .findAll('button')
      .filter((button) => button.classes().includes('bg-accent-600'))
      .map((button) => button.attributes('data-testid'))
    expect(filled).toEqual(['artist-radio-button'])
  })
})
