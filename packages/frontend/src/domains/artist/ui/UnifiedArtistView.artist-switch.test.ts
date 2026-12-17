import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import { getArtistByName, getArtistTopAlbums, getArtistTopTracks } from '@/platform/api/artistApi'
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
  const missing = err({ type: 'NOT_FOUND', message: 'none' })
  return {
    ...(await importOriginal<typeof import('@/platform/api/enrichmentApi')>()),
    getArtistEnrichment: vi.fn().mockResolvedValue(missing),
    getSimilarArtists: vi.fn().mockResolvedValue(missing),
  }
})

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

type TopTracksResult = Awaited<ReturnType<typeof getArtistTopTracks>>
type TopAlbumsResult = Awaited<ReturnType<typeof getArtistTopAlbums>>

const ARTIST_A = 'Radiohead'
const ARTIST_B = 'Portishead'

const tracksOf = (artist: string, titles: readonly string[]): TopTracksResult =>
  ok({
    artist,
    tracks: titles.map((title, index) => ({
      id: title,
      title,
      artist,
      album: 'Album',
      url: `file:///music/${title}.flac`,
      source: 'local' as const,
      playcount: 2,
      listeners: 1,
      rank: index + 1,
    })),
  })

const albumsRanked = (artist: string, titles: readonly string[]): TopAlbumsResult =>
  ok({
    artist,
    albums: titles.map((title, index) => ({ title, artist, playcount: 100, rank: index + 1 })),
  })

const tracksA = tracksOf(ARTIST_A, ['Creep', 'Karma Police'])
const tracksB = tracksOf(ARTIST_B, ['Glory Box', 'Roads'])

// Both artists own the same titles, so a stale ranking of A would reorder B.
const ALBUM_TITLES = ['Live', 'Greatest Hits', 'Unplugged'] as const
const albumsA = albumsRanked(ARTIST_A, ['Live', 'Unplugged', 'Greatest Hits'])
const albumsB = albumsRanked(ARTIST_B, ['Unplugged', 'Live', 'Greatest Hits'])

const serverError = err({ type: 'SERVER_ERROR', status: 503, message: 'down' } as const)

const byId = (testId: string): string => `[data-testid="${testId}"]`

const mockByArtist = <T>(forA: Promise<T>, forB: Promise<T>): ((name: string) => Promise<T>) => {
  return (name) => (name === ARTIST_A ? forA : forB)
}

enableAutoUnmount(afterEach)

const mountArtistA = async (): Promise<{
  readonly wrapper: VueWrapper
  readonly switchToB: () => Promise<void>
}> => {
  const router = await createTestRouter(
    [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
    `/artist/unified?name=${ARTIST_A}`,
  )
  const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
  await flushPromises()
  const switchToB = async (): Promise<void> => {
    await router.push({ name: 'unified-artist', query: { name: ARTIST_B } })
    await flushPromises()
    expect(wrapper.get(byId('artist-name')).text()).toBe(ARTIST_B)
  }
  return { wrapper, switchToB }
}

const albumOrder = (wrapper: VueWrapper): readonly string[] =>
  wrapper.findAll(`${byId('tidal-album-item')} ${byId('album-title')}`).map((node) => node.text())

describe('UnifiedArtistView — switching the artist', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(getArtistByName)
      .mockReset()
      .mockImplementation(async (name) =>
        ok({
          localAlbums: [],
          tidalAlbums: ALBUM_TITLES.map((title) => ({
            id: `${name}-${title}`,
            title,
            artist: name,
            source: 'tidal',
          })),
        }),
      )
    vi.mocked(getArtistTopTracks)
      .mockReset()
      .mockImplementation(mockByArtist(Promise.resolve(tracksA), Promise.resolve(tracksB)))
    vi.mocked(getArtistTopAlbums)
      .mockReset()
      .mockImplementation(mockByArtist(Promise.resolve(albumsA), Promise.resolve(albumsB)))
  })

  it('discards top tracks of the previous artist arriving after the new ones', async () => {
    const lateA = createDeferred<TopTracksResult>()
    vi.mocked(getArtistTopTracks).mockImplementation(
      mockByArtist(lateA.promise, Promise.resolve(tracksB)),
    )
    const { wrapper, switchToB } = await mountArtistA()
    await switchToB()
    expect(wrapper.get(byId('top-tracks-list')).text()).toContain('Glory Box')

    lateA.resolve(tracksA)
    await flushPromises()

    const list = wrapper.get(byId('top-tracks-list')).text()
    expect(list).toContain('Glory Box')
    expect(list).toContain('Roads')
    expect(wrapper.text()).not.toContain('Creep')
    expect(wrapper.text()).not.toContain('Karma Police')
  })

  it('keeps the placeholder when the previous artist answers before the new one', async () => {
    const lateA = createDeferred<TopTracksResult>()
    const pendingB = createDeferred<TopTracksResult>()
    vi.mocked(getArtistTopTracks).mockImplementation(mockByArtist(lateA.promise, pendingB.promise))
    const { wrapper, switchToB } = await mountArtistA()
    await switchToB()

    lateA.resolve(tracksA)
    await flushPromises()

    expect(wrapper.find(byId('top-tracks-loading')).exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Creep')

    pendingB.resolve(tracksB)
    await flushPromises()

    expect(wrapper.find(byId('top-tracks-loading')).exists()).toBe(false)
    expect(wrapper.get(byId('top-tracks-list')).text()).toContain('Glory Box')
  })

  it('shows no top tracks of the previous artist when the new request fails', async () => {
    vi.mocked(getArtistTopTracks).mockImplementation(
      mockByArtist(Promise.resolve(tracksA), Promise.resolve(serverError)),
    )
    const { wrapper, switchToB } = await mountArtistA()
    expect(wrapper.get(byId('top-tracks-list')).text()).toContain('Creep')

    await switchToB()

    expect(wrapper.find(byId('top-tracks-section')).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Creep')
  })

  it('ignores an album ranking of the previous artist that arrives late', async () => {
    const lateA = createDeferred<TopAlbumsResult>()
    vi.mocked(getArtistTopAlbums).mockImplementation(
      mockByArtist(lateA.promise, Promise.resolve(albumsB)),
    )
    const { wrapper, switchToB } = await mountArtistA()
    await switchToB()
    await wrapper.get(byId('artist-sort-popularity')).trigger('click')

    lateA.resolve(albumsA)
    await flushPromises()

    expect(albumOrder(wrapper)).toEqual(['Unplugged', 'Live', 'Greatest Hits'])
  })

  it('falls back to title order when the new album ranking fails', async () => {
    vi.mocked(getArtistTopAlbums).mockImplementation(
      mockByArtist(Promise.resolve(albumsA), Promise.resolve(serverError)),
    )
    const { wrapper, switchToB } = await mountArtistA()
    await wrapper.get(byId('artist-sort-popularity')).trigger('click')
    expect(albumOrder(wrapper)).toEqual(['Live', 'Unplugged', 'Greatest Hits'])

    await switchToB()

    expect(albumOrder(wrapper)).toEqual(['Greatest Hits', 'Live', 'Unplugged'])
  })
})
