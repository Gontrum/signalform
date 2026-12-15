import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import AlbumDetailView from './AlbumDetailView.vue'

const album = {
  id: '42',
  title: 'Dark Side of the Moon',
  artist: 'Pink Floyd',
  releaseYear: 1973,
  coverArtUrl: null,
  tracks: [1, 2, 3].map((trackNumber) => ({
    id: String(trackNumber),
    trackNumber,
    title: `Track ${trackNumber}`,
    artist: 'Pink Floyd',
    duration: 60,
    url: `file:///music/${trackNumber}.flac`,
  })),
}

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()

const postedRequests = (): readonly (readonly [string, unknown])[] =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([input, init]) => [new URL(String(input)).pathname, JSON.parse(String(init?.body))])

const mountAlbum = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [{ path: '/album/:albumId', component: AlbumDetailView }],
    '/album/42',
  )
  const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
  await vi.waitFor(() => {
    expect(wrapper.findAll('[data-testid="track-row-play"]')).toHaveLength(3)
  })
  return wrapper
}

describe('AlbumDetailView play requests', () => {
  beforeEach(() => {
    setupTestEnv()
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === 'POST') {
        return new Response(null, { status: 204 })
      }
      return new URL(String(input)).pathname === '/api/album/42'
        ? Response.json(album)
        : new Response(null, { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('a tap on a track inserts the album from that track on', async () => {
    const wrapper = await mountAlbum()

    await wrapper.findAll('[data-testid="track-row-play"]')[1]?.trigger('click')
    await flushPromises()

    expect(postedRequests()).toEqual([
      [
        '/api/queue/insert-and-play',
        { trackUrls: ['file:///music/2.flac', 'file:///music/3.flac'] },
      ],
    ])
  })

  it('Play album still replaces the queue', async () => {
    const wrapper = await mountAlbum()

    await wrapper.find('[data-testid="play-album-button"]').trigger('click')
    await flushPromises()

    expect(postedRequests()).toEqual([['/api/playback/play-album', { albumId: '42' }]])
  })
})
