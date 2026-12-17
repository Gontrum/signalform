import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok, type Result } from '@signalform/shared'
import { chooseFromQueueMenu, createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import {
  getArtistByName,
  getArtistTopAlbums,
  getArtistTopTracks,
  type ArtistTopTracksResponse,
} from '@/platform/api/artistApi'
import {
  getPlaybackStatus,
  insertAndPlay,
  pausePlayback,
  resumePlayback,
  type PlaybackApiError,
} from '@/platform/api/playbackApi'
import { addToQueue, addTrackListToQueue } from '@/platform/api/queueApi'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import type { Language } from '@/types/i18n'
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

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  const { ok } = await import('@signalform/shared')
  return {
    ...(await mockPlaybackApiModule()),
    pausePlayback: vi.fn().mockResolvedValue(ok(undefined)),
    resumePlayback: vi.fn().mockResolvedValue(ok(undefined)),
  }
})

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addTrackListToQueue: vi.fn(),
}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  const { err } = await import('@signalform/shared')
  const missing = err({ type: 'NOT_FOUND', message: 'none' })
  return {
    ...actual,
    getArtistEnrichment: vi.fn().mockResolvedValue(missing),
    getSimilarArtists: vi.fn().mockResolvedValue(missing),
  }
})

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

type TopTrack = ArtistTopTracksResponse['tracks'][number]

const urlOf = (rank: number): string => `file:///music/${String(rank)}.flac`

const makeTrack = (rank: number, overrides: Partial<TopTrack> = {}): TopTrack => ({
  id: `id-${String(rank)}`,
  title: `Title ${String(rank)}`,
  artist: 'Radiohead',
  album: `Album ${String(rank)}`,
  url: urlOf(rank),
  source: 'local',
  playcount: 1000,
  listeners: 500,
  rank,
  coverArtUrl: `http://lms/${String(rank)}.jpg`,
  ...overrides,
})

const threeTracks = [1, 2, 3].map((rank) => makeTrack(rank))

const reportFromLms = (status: 'playing' | 'paused', url: string): void => {
  vi.mocked(getPlaybackStatus).mockResolvedValue(
    ok({
      status,
      currentTime: 0,
      queuePreview: [],
      currentTrack: {
        id: '4711',
        title: 'From LMS',
        artist: 'Artist',
        album: 'Album',
        url,
        source: 'local' as const,
      },
    }),
  )
}

const mountArtist = async (
  tracks: readonly TopTrack[] = threeTracks,
  language: Language = 'en',
): Promise<VueWrapper> => {
  setupTestEnv().setLanguage(language)
  vi.mocked(getArtistTopTracks).mockResolvedValue(ok({ artist: 'Radiohead', tracks }))
  const router = await createTestRouter(
    [{ path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView }],
    '/artist/unified?name=Radiohead',
  )
  const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const clickRow = async (
  wrapper: VueWrapper,
  index: number,
  testid = 'track-row-play',
): Promise<void> => {
  await wrapper.findAll(`[data-testid="${testid}"]`)[index]?.trigger('click')
}

const rowAttributes = (wrapper: VueWrapper, name: string): readonly (string | undefined)[] =>
  wrapper.findAll('[data-testid="track-row-play"]').map((row) => row.attributes(name))

const textsOf = (wrapper: VueWrapper, testid: string): readonly string[] =>
  wrapper.findAll(`[data-testid="${testid}"]`).map((element) => element.text())

const insertedUrls = (): readonly (readonly string[])[] =>
  vi.mocked(insertAndPlay).mock.calls.map(([urls]) => urls)

describe('UnifiedArtistView — top track rows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getArtistByName).mockResolvedValue(ok({ localAlbums: [], tidalAlbums: [] }))
    vi.mocked(getArtistTopAlbums).mockResolvedValue(ok({ artist: 'Radiohead', albums: [] }))
    vi.mocked(getPlaybackStatus).mockResolvedValue(
      ok({ status: 'stopped', currentTime: 0, queuePreview: [] }),
    )
    vi.mocked(insertAndPlay).mockResolvedValue(ok(undefined))
    vi.mocked(addToQueue).mockResolvedValue(ok(undefined))
  })

  it('a tap plays only that track, not the ones behind it', async () => {
    const wrapper = await mountArtist()

    await clickRow(wrapper, 1)
    await flushPromises()

    expect(insertedUrls()).toEqual([[urlOf(2)]])
    expect(usePlaybackStore().currentTrack).toEqual({
      id: 'id-2',
      title: 'Title 2',
      artist: 'Radiohead',
      album: 'Album 2',
      url: urlOf(2),
      source: 'local',
      coverArtUrl: 'http://lms/2.jpg',
    })
    expect(rowAttributes(wrapper, 'aria-current')).toEqual([undefined, 'true', undefined])
  })

  it.each([
    { status: 'playing', calls: { insert: 0, pause: 1, resume: 0 } },
    { status: 'paused', calls: { insert: 0, pause: 0, resume: 1 } },
  ] as const)('a tap on the $status track sends $calls', async ({ status, calls }) => {
    reportFromLms(status, urlOf(2))
    const wrapper = await mountArtist()

    await clickRow(wrapper, 1)
    await flushPromises()

    expect({
      insert: vi.mocked(insertAndPlay).mock.calls.length,
      pause: vi.mocked(pausePlayback).mock.calls.length,
      resume: vi.mocked(resumePlayback).mock.calls.length,
    }).toEqual(calls)
  })

  it('marks one row as pending and ignores further taps, even if two ranks share a track', async () => {
    const held = createDeferred<Result<void, PlaybackApiError>>()
    vi.mocked(insertAndPlay).mockReturnValueOnce(held.promise)
    const wrapper = await mountArtist([
      makeTrack(1),
      makeTrack(2, { id: 'id-1', url: urlOf(1) }),
      makeTrack(3),
    ])

    await clickRow(wrapper, 1)
    await clickRow(wrapper, 1)
    await clickRow(wrapper, 2)

    expect(insertedUrls()).toEqual([[urlOf(1)]])
    expect(rowAttributes(wrapper, 'aria-busy')).toEqual([undefined, 'true', undefined])

    held.resolve(ok(undefined))
    await flushPromises()
    expect(rowAttributes(wrapper, 'aria-busy')).toEqual([undefined, undefined, undefined])
  })

  it('leaves no row marked or pending when the insert fails', async () => {
    vi.mocked(insertAndPlay).mockResolvedValue(err({ type: 'NETWORK_ERROR', message: 'refused' }))
    const wrapper = await mountArtist()

    await clickRow(wrapper, 1)
    await flushPromises()

    expect(rowAttributes(wrapper, 'aria-busy')).toEqual([undefined, undefined, undefined])
    expect(rowAttributes(wrapper, 'aria-current')).toEqual([undefined, undefined, undefined])
    expect(usePlaybackStore().error).toBe('Play: no connection')
  })

  it('disables row and menu of a track without a url and sends nothing', async () => {
    const wrapper = await mountArtist([makeTrack(1), makeTrack(2, { url: '' }), makeTrack(3)])

    await clickRow(wrapper, 1)
    await clickRow(wrapper, 1, 'track-row-menu')
    await flushPromises()

    const disabledStates = (testid: string): readonly boolean[] =>
      wrapper
        .findAll(`[data-testid="${testid}"]`)
        .map((button) => button.attributes('disabled') !== undefined)
    expect(disabledStates('track-row-play')).toEqual([false, true, false])
    expect(disabledStates('track-row-menu')).toEqual([false, true, false])
    expect(insertAndPlay).not.toHaveBeenCalled()
    expect(addToQueue).not.toHaveBeenCalled()
  })

  it.each([
    { outcome: 'success', result: ok(undefined), ms: 1500 },
    {
      outcome: 'error',
      result: err({ type: 'NETWORK_ERROR' as const, message: 'refused' }),
      ms: 2000,
    },
  ])(
    '"Add to end of queue" queues only its track and shows $outcome on that row for $ms ms',
    async ({ outcome, result, ms }) => {
      vi.mocked(addToQueue).mockResolvedValue(result)
      const wrapper = await mountArtist()
      vi.useFakeTimers()
      const rowsShowing = (): readonly boolean[] =>
        wrapper
          .findAll('[data-testid="track-row"]')
          .map((row) => row.find(`[data-testid="queue-menu-${outcome}"]`).exists())

      try {
        await chooseFromQueueMenu(
          wrapper.findAll('[data-testid="track-row-menu"]')[1],
          'add-to-end',
        )
        await flushPromises()

        expect(vi.mocked(addToQueue).mock.calls).toEqual([[urlOf(2)]])
        expect(addTrackListToQueue).not.toHaveBeenCalled()
        expect(insertAndPlay).not.toHaveBeenCalled()
        expect(rowsShowing()).toEqual([false, true, false])

        await vi.advanceTimersByTimeAsync(ms - 1)
        expect(rowsShowing()).toEqual([false, true, false])
        await vi.advanceTimersByTimeAsync(1)
        expect(rowsShowing()).toEqual([false, false, false])
      } finally {
        vi.useRealTimers()
      }
    },
  )

  it('renders an ordered list with the rank instead of the cover, and the album alone', async () => {
    const wrapper = await mountArtist([makeTrack(4), makeTrack(12)])

    const list = wrapper.get('[data-testid="top-tracks-list"]')
    expect(list.element.tagName).toBe('OL')
    expect([...list.element.children].map(({ tagName }) => tagName)).toEqual(['LI', 'LI'])
    expect(textsOf(wrapper, 'track-row-number')).toEqual(['4', '12'])
    expect(textsOf(wrapper, 'track-row-subline')).toEqual(['Album 4', 'Album 12'])
    expect(wrapper.find('[data-testid="track-row-cover"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="quality-badge"]').exists()).toBe(false)
  })

  it.each([
    { language: 'en', status: 'playing', action: 'Pause', queue: 'More options for Title 1' },
    { language: 'en', status: 'paused', action: 'Play', queue: 'More options for Title 1' },
    {
      language: 'de',
      status: 'playing',
      action: 'Pause',
      queue: 'Weitere Optionen für Title 1',
    },
    {
      language: 'de',
      status: 'paused',
      action: 'Abspielen',
      queue: 'Weitere Optionen für Title 1',
    },
  ] as const)(
    'labels the $status row in $language',
    async ({ language, status, action, queue }) => {
      reportFromLms(status, urlOf(1))
      const wrapper = await mountArtist(threeTracks, language)
      const row = wrapper.get('[data-testid="track-row"]')

      expect(row.get('[data-testid="track-row-action"]').text()).toBe(action)
      expect(row.get('[data-testid="track-row-menu"]').attributes('aria-label')).toBe(queue)
    },
  )
})
