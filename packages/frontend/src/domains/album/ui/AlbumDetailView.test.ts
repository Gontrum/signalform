import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import AlbumDetailView from './AlbumDetailView.vue'
import type { AlbumDetailResponse } from '@/platform/api/albumApi'
import type { AlbumEnrichment } from '@/platform/api/enrichmentApi'
import { createDeferred, setupTestEnv, createTestRouter } from '@/test-utils'
import type { Router } from 'vue-router'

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

const makeAlbumDetail = (overrides: Partial<AlbumDetailResponse> = {}): AlbumDetailResponse => ({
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
    {
      id: '2',
      trackNumber: 2,
      title: 'Breathe',
      artist: 'Pink Floyd',
      duration: 163,
      url: 'file:///music/2.flac',
    },
  ],
  ...overrides,
})

describe('AlbumDetailView', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()

    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],

      '/album/42',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('shows loading state initially', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockReturnValue(new Promise(() => {}))

    const { wrapper } = await mountView()

    expect(wrapper.find('[data-testid="loading-state"]').exists()).toBe(true)
  })

  it('renders album title, artist, year after successful load', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-title"]').text()).toBe('Dark Side of the Moon')
    expect(wrapper.find('[data-testid="artist-link-button"]').text()).toBe('Pink Floyd')
    expect(wrapper.find('[data-testid="album-year"]').text()).toBe('1973')
  })

  it('PageHeader title reflects the loaded album title once status is success', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const header = wrapper.find('[data-testid="page-header"]')
    expect(header.exists()).toBe(true)
    expect(header.find('h1').text()).toBe('Dark Side of the Moon')
  })

  it('renders tracklist with correct number of items', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.findAll('[data-testid="track-row"]')).toHaveLength(2)
  })

  it('shows "Play Album" button', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid^="play-album-button"]').exists()).toBe(true)
  })

  it('shows error-not-found state on 404', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'Album not found' },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="error-not-found"]').exists()).toBe(true)
  })

  it('shows error-server state on 503', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: false,
      error: { type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="error-server"]').exists()).toBe(true)
  })

  it('shows quality badge when track has audioQuality', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({
        tracks: [
          {
            id: '1',
            trackNumber: 1,
            title: 'Breathe',
            artist: 'Pink Floyd',
            duration: 163,
            url: 'file:///music/1.flac',
            audioQuality: {
              format: 'FLAC',
              bitrate: 1411000,
              sampleRate: 44100,
              lossless: true,
            },
          },
        ],
      }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="quality-badge"]').text()).toBe('FLAC 1411/44.1')
  })

  it('shows no duration when track duration is 0', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({
        tracks: [
          {
            id: '1',
            trackNumber: 1,
            title: 'Track',
            artist: 'Artist',
            duration: 0,
            url: 'file:///music/1.flac',
          },
        ],
      }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="track-row"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="track-row-duration"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('0:00')
  })

  it('shows music note fallback when no coverArtUrl', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ coverArtUrl: null }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-cover-fallback"]').exists()).toBe(true)
  })

  it('cover shows fallback on image load error', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ coverArtUrl: 'http://bad.url/cover.jpg' }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const img = wrapper.find('[data-testid="album-cover-image"]')
    if (img.exists()) {
      await img.trigger('error')
      await nextTick()
      expect(wrapper.find('[data-testid="album-cover-fallback"]').exists()).toBe(true)
    }
  })

  it('calls playAlbum with albumId on Play Album click', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { playAlbum } = await import('@/platform/api/playbackApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    await wrapper.find('[data-testid^="play-album-button"]').trigger('click')
    await nextTick()

    expect(playAlbum).toHaveBeenCalledWith('42')
  })

  it('calls insertAndPlay with the urls from the tapped track on', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { insertAndPlay } = await import('@/platform/api/playbackApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const rows = wrapper.findAll('[data-testid="track-row-play"]')
    await rows[0]?.trigger('click')
    await nextTick()

    expect(insertAndPlay).toHaveBeenCalledWith(['file:///music/1.flac', 'file:///music/2.flac'])
  })

  it('root div has bg-white class (not bg-background-primary)', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockReturnValue(new Promise(() => {}))

    const { wrapper } = await mountView()

    const root = wrapper.find('[data-testid="album-detail-view"]')
    expect(root.classes()).toContain('bg-white')
  })

  it('album title has text-neutral-900 class', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const title = wrapper.find('[data-testid="album-title"]')
    expect(title.classes()).toContain('text-neutral-900')
  })

  it('track number is not 0 when correctly mocked', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({
        tracks: [
          {
            id: '1',
            trackNumber: 3,
            title: 'Money',
            artist: 'Pink Floyd',
            duration: 382,
            url: 'file:///music/1.flac',
          },
        ],
      }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.text()).toContain('3')
    expect(wrapper.text()).not.toContain(' 0 ')
  })

  it('does not show year when releaseYear is null', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ releaseYear: null }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-year"]').exists()).toBe(false)
  })

  it('shows album-level artist (not track composer) in album-artist element', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ artist: 'Die Toten Hosen' }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="artist-link-button"]').text()).toBe('Die Toten Hosen')
  })

  it('renders album title in header from track album field', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ title: 'Dark Side of the Moon' }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-title"]').text()).toBe('Dark Side of the Moon')
  })

  // root div must use internal scrolling within the app layout
  it('root div has overflow-y-auto class for internal scrolling', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockReturnValue(new Promise(() => {}))

    const { wrapper } = await mountView()

    const root = wrapper.find('[data-testid="album-detail-view"]')
    expect(root.classes()).toContain('overflow-y-auto')
    expect(root.classes()).toContain('h-full')
    expect(root.classes()).toContain('min-h-0')
    expect(root.classes()).not.toContain('min-h-screen')
  })

  // Bugfix: artist name is always a clickable button (navigates to unified-artist by name)
  it('artist name renders as button for local albums (no tidalArtistId in history.state)', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ artist: 'Pink Floyd' }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const btn = wrapper.find('[data-testid="artist-link-button"]')
    expect(btn.exists()).toBe(true)
    expect(btn.element.tagName).toBe('BUTTON')
    expect(btn.text()).toBe('Pink Floyd')
  })

  // Bugfix: clicking artist on local album navigates to unified-artist?name=
  it('clicking artist button on local album navigates to unified-artist view', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ artist: 'Pink Floyd' }),
    })

    const router = await createTestRouter(
      [
        { path: '/album/:albumId', component: AlbumDetailView },
        { path: '/artist/unified', name: 'unified-artist', component: { template: '<div />' } },
      ],
      '/album/42',
    )
    const pushSpy = vi.spyOn(router, 'push')

    const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
    await nextTick()
    await nextTick()
    await nextTick()

    await wrapper.find('[data-testid="artist-link-button"]').trigger('click')
    await nextTick()

    expect(pushSpy).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'unified-artist', query: { name: 'Pink Floyd' } }),
    )
  })
})

describe('AlbumDetailView — regression: local numeric album IDs', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()

    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],

      '/album/92',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('albumId "92" calls getAlbumDetail, NOT getTidalAlbumDetail', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({ id: '92' }),
    })

    await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(getAlbumDetail).toHaveBeenCalledWith('92')
    expect(getTidalAlbumDetail).not.toHaveBeenCalled()
  })

  // Note: the year-string regression guard (string "2008" → Zod PARSE_ERROR) is in albumApi.test.ts.
  // This test verifies the view renders correctly after the backend returns a proper number.
  it('albumId "92" renders album data from getAlbumDetail response', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({
        id: '92',
        title: 'Taylor Swift',
        artist: 'Taylor Swift',
        releaseYear: 2008,
      }),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-title"]').text()).toBe('Taylor Swift')
    expect(wrapper.find('[data-testid="album-year"]').text()).toBe('2008')
  })
})

describe('AlbumDetailView — Tidal album play from LibraryView', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],

      '/album/4.0',
    )
    window.history.replaceState(
      {
        ...window.history.state,
        tidalTitle: 'Kind of Blue',
        tidalArtist: 'Miles Davis',
        tidalCoverArtUrl: 'http://lms/imageproxy/abc/image.jpg',
      },
      '',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('calls getTidalAlbumDetail with LibraryView albumId "4.0" on mount', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '4.0',
        title: 'Kind of Blue',
        artist: 'Miles Davis',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })

    await mountView()
    await nextTick()
    await nextTick()

    expect(getTidalAlbumDetail).toHaveBeenCalledWith('4.0')
  })

  it('"Play Album" button exists for Tidal LibraryView album', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '4.0',
        title: 'Kind of Blue',
        artist: 'Miles Davis',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid^="play-album-button"]').exists()).toBe(true)
  })

  it('clicking "Play Album" calls playAlbum("4.0")', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    const { playAlbum } = await import('@/platform/api/playbackApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '4.0',
        title: 'Kind of Blue',
        artist: 'Miles Davis',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()

    await wrapper.find('[data-testid^="play-album-button"]').trigger('click')
    await nextTick()

    expect(playAlbum).toHaveBeenCalledWith('4.0')
  })
})

describe('AlbumDetailView — Tidal album play from ArtistDetailView', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],
      '/album/6.0.1.0',
    )
    window.history.replaceState(
      {
        ...window.history.state,
        tidalTitle: 'When I Fall In Love',
        tidalArtist: 'Bill Evans',
        tidalCoverArtUrl: 'http://lms/imageproxy/abc/image.jpg',
        tidalArtistId: '6.0',
        tidalArtistName: 'Bill Evans',
      },
      '',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('calls getTidalAlbumDetail with artist-browse albumId "6.0.1.0" on mount', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '6.0.1.0',
        title: 'When I Fall In Love',
        artist: 'Bill Evans',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })

    await mountView()
    await nextTick()
    await nextTick()

    expect(getTidalAlbumDetail).toHaveBeenCalledWith('6.0.1.0')
  })

  it('"Play Album" button exists for Tidal artist-browse album', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '6.0.1.0',
        title: 'When I Fall In Love',
        artist: 'Bill Evans',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid^="play-album-button"]').exists()).toBe(true)
  })

  it('clicking "Play Album" calls playAlbum("6.0.1.0")', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    const { playAlbum } = await import('@/platform/api/playbackApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '6.0.1.0',
        title: 'When I Fall In Love',
        artist: 'Bill Evans',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()

    await wrapper.find('[data-testid^="play-album-button"]').trigger('click')
    await nextTick()

    expect(playAlbum).toHaveBeenCalledWith('6.0.1.0')
  })
})

describe('AlbumDetailView — Tidal album with "7_" prefix ID', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],

      '/album/7_sabrina carpenter.2.0.1.4',
    )
    window.history.replaceState(
      {
        ...window.history.state,
        tidalTitle: 'Emails I Cant Send',
        tidalArtist: 'Sabrina Carpenter',
        tidalCoverArtUrl: 'http://lms/imageproxy/abc/image.jpg',
      },
      '',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('calls getTidalAlbumDetail for "7_" prefix ID (not getAlbumDetail)', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '7_sabrina carpenter.2.0.1.4',
        title: 'Emails I Cant Send',
        artist: 'Sabrina Carpenter',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })

    await mountView()
    await nextTick()
    await nextTick()

    expect(getTidalAlbumDetail).toHaveBeenCalledWith('7_sabrina carpenter.2.0.1.4')
    expect(getAlbumDetail).not.toHaveBeenCalled()
  })
})

describe('AlbumDetailView — Tidal mode with artist navigation', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  const mountTidalAlbumView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [
        { path: '/album/:albumId', component: AlbumDetailView },
        { path: '/artist/unified', name: 'unified-artist', component: { template: '<div />' } },
      ],
      '/album/6.0.1.0',
    )
    // Navigate to a Tidal album (ID has dots → isTidalAlbumId = true)
    // Set Tidal metadata + tidalArtistId in history.state
    window.history.replaceState(
      {
        ...window.history.state,
        tidalTitle: 'When I Fall In Love',
        tidalArtist: 'Bill Evans',
        tidalCoverArtUrl: 'http://lms/imageproxy/abc/image.jpg',
        tidalArtistId: '6.0',
        tidalArtistName: 'Bill Evans',
      },
      '',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('renders artist name as button when tidalArtistId is in history.state', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '6.0.1.0',
        title: 'When I Fall In Love',
        artist: 'Bill Evans',
        coverArtUrl: 'http://lms/imageproxy/abc/image.jpg',
        tracks: [],
        totalCount: 0,
      },
    })

    const { wrapper } = await mountTidalAlbumView()
    await nextTick()
    await nextTick()

    const artistButton = wrapper.find('[data-testid="artist-link-button"]')
    expect(artistButton.exists()).toBe(true)
    expect(artistButton.element.tagName).toBe('BUTTON')
    expect(artistButton.text()).toBe('Bill Evans')
  })

  it('clicking artist button navigates to unified-artist?name=artist', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '6.0.1.0',
        title: 'When I Fall In Love',
        artist: 'Bill Evans',
        coverArtUrl: 'http://lms/imageproxy/abc/image.jpg',
        tracks: [],
        totalCount: 0,
      },
    })

    const { wrapper, router } = await mountTidalAlbumView()
    const pushSpy = vi.spyOn(router, 'push')
    await nextTick()
    await nextTick()

    const artistButton = wrapper.find('[data-testid="artist-link-button"]')
    await artistButton.trigger('click')
    await nextTick()

    expect(pushSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'unified-artist',
        query: { name: 'Bill Evans' },
      }),
    )
  })
})

describe('AlbumDetailView — queue buttons', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()

    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
  })

  const mountLocalView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],

      '/album/42',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('renders add-to-queue button for each track', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountLocalView()
    await nextTick()
    await nextTick()
    await nextTick()

    const addButtons = wrapper.findAll('[data-testid="track-row-add-to-queue"]')
    expect(addButtons).toHaveLength(2)
  })

  it('track row is disabled when track.url is empty', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail({
        tracks: [
          { id: '1', trackNumber: 1, title: 'No URL Track', artist: 'X', duration: 60, url: '' },
        ],
      }),
    })

    const { wrapper } = await mountLocalView()
    await nextTick()
    await nextTick()
    await nextTick()

    const btn = wrapper.find('[data-testid="track-row-add-to-queue"]')
    expect(btn.attributes('disabled')).toBeDefined()
    const row = wrapper.find('[data-testid="track-row-play"]')
    expect(row.attributes('disabled')).toBeDefined()
  })

  it('renders "Add Album to Queue" button', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    const { wrapper } = await mountLocalView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid^="add-album-to-queue-button"]').exists()).toBe(true)
  })
})

describe('AlbumDetailView — Tidal Search Album path', () => {
  const tidalSearchHistoryState = {
    coverArtUrl: 'http://example.com/cover.jpg',
    trackUrls: ['tidal://111.flc', 'tidal://222.flc'],
    trackTitles: ['Airbag', 'Paranoid Android'],
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [
        { path: '/album/tidal-search', name: 'tidal-search-album', component: AlbumDetailView },
        { path: '/album/:albumId', name: 'album-detail', component: AlbumDetailView },
      ],
      '/album/tidal-search?title=OK+Computer&artist=Radiohead',
    )
    window.history.replaceState({ ...window.history.state, ...tidalSearchHistoryState }, '')
    const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
    return { wrapper, router }
  }

  it('route /album/tidal-search uses tidal-search-album route name', async () => {
    const { router } = await mountView()
    expect(router.currentRoute.value.name).toBe('tidal-search-album')
    expect(router.currentRoute.value.path).toBe('/album/tidal-search')
  })

  it('renders album metadata from query params and history.state', async () => {
    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-title"]').text()).toBe('OK Computer')
    expect(wrapper.find('[data-testid="artist-link-button"]').text()).toBe('Radiohead')
    expect(wrapper.find('[data-testid="album-track-count"]').text()).toBe('2 tracks')
  })

  it('renders track titles from history.state', async () => {
    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.text()).toContain('Airbag')
    expect(wrapper.text()).toContain('Paranoid Android')
  })

  // does NOT call getTidalAlbumTracksBySearch — data comes from history.state only
  it('does NOT make any API call on mount', async () => {
    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')

    await mountView()
    await nextTick()
    await nextTick()

    expect(getTidalAlbumDetail).not.toHaveBeenCalled()
  })

  // Play Album uses history.state track URLs
  it('Play Album button calls playTidalSearchAlbum with history.state URLs', async () => {
    const { playTidalSearchAlbum } = await import('@/platform/api/playbackApi')

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    await wrapper.find('[data-testid^="play-album-button"]').trigger('click')
    await nextTick()

    expect(playTidalSearchAlbum).toHaveBeenCalledWith('OK Computer', 'Radiohead', [
      'tidal://111.flc',
      'tidal://222.flc',
    ])
  })

  // Add Album to Queue uses history.state track URLs
  it('Add Album to Queue calls addTidalSearchAlbumToQueue with history.state URLs', async () => {
    const { addTidalSearchAlbumToQueue } = await import('@/platform/api/queueApi')

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    await wrapper.find('[data-testid^="add-album-to-queue-button"]').trigger('click')
    await nextTick()

    expect(addTidalSearchAlbumToQueue).toHaveBeenCalledWith('OK Computer', 'Radiohead', [
      'tidal://111.flc',
      'tidal://222.flc',
    ])
  })

  // Bookmarked URL (no history.state trackUrls) — shows album with no tracks
  it('renders album with no tracks when history.state has no trackUrls (bookmarked URL)', async () => {
    const router = await createTestRouter(
      [{ path: '/album/tidal-search', name: 'tidal-search-album', component: AlbumDetailView }],
      '/album/tidal-search?title=OK+Computer&artist=Radiohead',
    )
    // Clear history.state to simulate a bookmarked URL with no track data
    window.history.replaceState({ key: window.history.state?.key }, '')
    const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-title"]').text()).toBe('OK Computer')
    expect(wrapper.find('[data-testid="artist-link-button"]').text()).toBe('Radiohead')
    // 0 tracks is acceptable for bookmarked URLs
    expect(wrapper.find('[data-testid="album-track-count"]').text()).toBe('0 tracks')
  })
})

describe('AlbumDetailView — enrichment', () => {
  const makeEnrichment = (): AlbumEnrichment => ({
    name: 'Dark Side of the Moon',
    listeners: 1234567,
    playcount: 9876543,
    tags: ['progressive rock', 'psychedelic'],
    wiki: 'A great album.',
  })

  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()

    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],

      '/album/42',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('calls getAlbumEnrichment with album artist and title after detail loads', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })

    await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(getAlbumEnrichment).toHaveBeenCalledWith('Pink Floyd', 'Dark Side of the Moon')
  })

  it('renders enrichment-stats with listener and playcount text when enrichment succeeds', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: true,
      value: makeEnrichment(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const stats = wrapper.find('[data-testid="enrichment-stats"]')
    expect(stats.exists()).toBe(true)
    expect(stats.text()).toContain('listeners')
    expect(stats.text()).toContain('plays')
  })

  it('renders enrichment-wiki when wiki is non-empty', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: true,
      value: makeEnrichment(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const wiki = wrapper.find('[data-testid="enrichment-wiki"]')
    expect(wiki.exists()).toBe(true)
    expect(wiki.text()).toBe('A great album.')
  })

  it('enrichment-wiki absent when wiki is empty string', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: true,
      value: { ...makeEnrichment(), wiki: '' },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="enrichment-wiki"]').exists()).toBe(false)
  })

  it('renders enrichment-tags chips when tags non-empty', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: true,
      value: makeEnrichment(),
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const tagsContainer = wrapper.find('[data-testid="enrichment-tags"]')
    expect(tagsContainer.exists()).toBe(true)
    expect(tagsContainer.text()).toContain('progressive rock')
    expect(tagsContainer.text()).toContain('psychedelic')
  })

  it('enrichment-tags absent when tags array is empty', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: true,
      value: { ...makeEnrichment(), tags: [] },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="enrichment-tags"]').exists()).toBe(false)
  })

  it('shows localized NOT_FOUND error message when enrichment returns NOT_FOUND', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-enrichment-error-not-found"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('No additional album information is available.')
  })

  it('shows localized UNAVAILABLE error message when enrichment returns SERVER_ERROR', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'SERVER_ERROR', status: 503, message: 'Discovery unavailable' },
    })

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-enrichment-error-unavailable"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Album information is currently unavailable.')
  })

  it('renders German localized UNAVAILABLE error when language is set to de', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    const { useI18nStore } = await import('@/app/i18nStore')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'SERVER_ERROR', status: 503, message: 'Discovery unavailable' },
    })

    const store = useI18nStore()
    store.setLanguage('de')

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    const msg = wrapper.find('[data-testid="album-enrichment-error-unavailable"]')
    expect(msg.exists()).toBe(true)
    expect(msg.text()).toBe('Albuminformationen sind derzeit nicht verfügbar.')
  })

  it('enrichment block wrapper absent when enrichment returns NOT_FOUND (tracklist still renders)', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    // getAlbumEnrichment already defaults to NOT_FOUND in beforeEach

    const { wrapper } = await mountView()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-enrichment-error-not-found"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="enrichment-block"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="tracklist"]').exists()).toBe(true)
  })

  it('getAlbumEnrichment IS called for Tidal albums using title and artist from history.state', async () => {
    const tidalRouter = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],
      '/album/4.0',
    )
    window.history.replaceState(
      {
        ...window.history.state,
        tidalTitle: 'Kind of Blue',
        tidalArtist: 'Miles Davis',
        tidalCoverArtUrl: null,
      },
      '',
    )

    const { getTidalAlbumDetail } = await import('@/platform/api/tidalAlbumsApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getTidalAlbumDetail).mockResolvedValue({
      ok: true,
      value: {
        id: '4.0',
        title: 'Kind of Blue',
        artist: 'Miles Davis',
        coverArtUrl: '',
        tracks: [],
        totalCount: 0,
      },
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })

    mount(AlbumDetailView, { global: { plugins: [tidalRouter] } })
    await nextTick()
    await nextTick()

    expect(getAlbumEnrichment).toHaveBeenCalledWith('Miles Davis', 'Kind of Blue')
  })
})

describe('AlbumDetailView — loading skeletons', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  const mountView = async (): Promise<{
    readonly wrapper: ReturnType<typeof mount>
    readonly router: Router
  }> => {
    const router = await createTestRouter(
      [{ path: '/album/:albumId', component: AlbumDetailView }],

      '/album/42',
    )
    const wrapper = mount(AlbumDetailView, {
      global: { plugins: [router] },
    })
    return { wrapper, router }
  }

  it('album-enrichment-skeleton is visible while getAlbumEnrichment is in flight', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    // Deferred enrichment — does not resolve during primary-data drain
    const deferredEnrichment = createDeferred<Awaited<ReturnType<typeof getAlbumEnrichment>>>()
    vi.mocked(getAlbumEnrichment).mockReturnValueOnce(deferredEnrichment.promise)

    const { wrapper } = await mountView()
    // Drain primary fetch + status update
    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="album-enrichment-skeleton"]').exists()).toBe(true)

    // Resolve to clean up
    deferredEnrichment.resolve({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })
    await flushPromises()
  })

  it('album-enrichment-skeleton is absent after getAlbumEnrichment resolves', async () => {
    const { getAlbumDetail } = await import('@/platform/api/albumApi')
    const { getAlbumEnrichment } = await import('@/platform/api/enrichmentApi')
    vi.mocked(getAlbumDetail).mockResolvedValue({
      ok: true,
      value: makeAlbumDetail(),
    })
    vi.mocked(getAlbumEnrichment).mockResolvedValue({
      ok: false,
      error: { type: 'NOT_FOUND', message: 'No enrichment' },
    })

    const { wrapper } = await mountView()
    await flushPromises()

    expect(wrapper.find('[data-testid="album-enrichment-skeleton"]').exists()).toBe(false)
  })
})
