import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, type DOMWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import SearchResultsList from './SearchResultsList.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import type { AlbumResult } from '../core/types'

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

vi.mock('@/platform/api/playbackApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    insertAndPlay: vi.fn().mockResolvedValue(ok(undefined)),
    playTrackList: vi.fn().mockResolvedValue(ok(undefined)),
    playTidalSearchAlbum: vi.fn().mockResolvedValue(ok(undefined)),
    setVolume: vi.fn().mockResolvedValue(ok(undefined)),
    getVolume: vi.fn().mockResolvedValue(ok(50)),
    getPlaybackStatus: vi
      .fn()
      .mockResolvedValue(
        ok({ status: 'stopped', currentTime: 0, currentTrack: null, queuePreview: [] }),
      ),
  }
})

const BADGE = '[data-testid="quality-badge"]'

const album: AlbumResult = {
  id: 'album-1',
  title: 'Mezzanine',
  artist: 'Massive Attack',
  trackCount: 11,
}

const mountAlbumRow = async (
  overrides: Partial<AlbumResult>,
): Promise<Omit<DOMWrapper<Element>, 'exists'>> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(SearchResultsList, {
    props: { results: [], albums: [{ ...album, ...overrides }] },
    global: { plugins: [router] },
  })
  await nextTick()
  return wrapper.get('[data-testid="album-result-item-album-1"]')
}

describe('SearchResultsList — album source badge', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it.each(['local', 'qobuz', 'tidal'] as const)(
    'is neutral, spaced and outside any button for source=%s',
    async (source) => {
      const badge = (await mountAlbumRow({ source })).get(BADGE)

      expect(badge.classes()).toEqual(
        expect.arrayContaining(['ml-4', 'bg-surface-sunken', 'text-text-muted']),
      )
      expect(badge.element.closest('button, [role="button"]')).toBeNull()
    },
  )

  it('is absent when the album source is unknown', async () => {
    const row = await mountAlbumRow({ source: 'unknown' })

    expect(row.find(BADGE).exists()).toBe(false)
  })

  it.each([
    ['an album id', { albumId: '42' }],
    ['track urls', { trackUrls: ['tidal://111.flc'] }],
  ] as const)('gives way to the action buttons for an album with %s', async (_case, overrides) => {
    const row = await mountAlbumRow({ source: 'tidal', ...overrides })

    expect(row.find('[data-testid="play-album-text"]').exists()).toBe(true)
    expect(row.find(BADGE).exists()).toBe(false)
  })
})
