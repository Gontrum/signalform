import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok, type Result } from '@signalform/shared'
import { chooseFromQueueMenu, createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import { getAlbumDetail } from '@/platform/api/albumApi'
import {
  getPlaybackStatus,
  insertAndPlay,
  pausePlayback,
  playAlbum,
  playTidalSearchAlbum,
  resumePlayback,
  type PlaybackApiError,
} from '@/platform/api/playbackApi'
import { addToQueue } from '@/platform/api/queueApi'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import type { AlbumTrack } from '../core/types'
import AlbumDetailView from './AlbumDetailView.vue'

vi.mock('@/platform/api/albumApi', () => ({ getAlbumDetail: vi.fn() }))

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  const { ok } = await import('@signalform/shared')
  return {
    ...(await mockPlaybackApiModule()),
    playAlbum: vi.fn().mockResolvedValue(ok(undefined)),
    playTidalSearchAlbum: vi.fn().mockResolvedValue(ok(undefined)),
    pausePlayback: vi.fn().mockResolvedValue(ok(undefined)),
    resumePlayback: vi.fn().mockResolvedValue(ok(undefined)),
  }
})

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  addAlbumToQueue: vi.fn(),
  addTidalSearchAlbumToQueue: vi.fn(),
}))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/enrichmentApi')>()
  const { err } = await import('@signalform/shared')
  return {
    ...actual,
    getAlbumEnrichment: vi.fn().mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' })),
  }
})

const urlOf = (trackNumber: number): string => `file:///music/${String(trackNumber)}.flac`

const makeTrack = (trackNumber: number, overrides: Partial<AlbumTrack> = {}): AlbumTrack => ({
  id: `id-${String(trackNumber)}`,
  trackNumber,
  title: `Title ${String(trackNumber)}`,
  artist: `Artist ${String(trackNumber)}`,
  duration: 60 + trackNumber,
  url: urlOf(trackNumber),
  ...overrides,
})

const fourTracks = [1, 2, 3, 4].map((trackNumber) => makeTrack(trackNumber))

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

const mountAlbum = async (tracks: readonly AlbumTrack[] = fourTracks): Promise<VueWrapper> => {
  vi.mocked(getAlbumDetail).mockResolvedValue(
    ok({
      id: '42',
      title: 'Mezzanine',
      artist: 'Massive Attack',
      releaseYear: 1998,
      coverArtUrl: 'http://lms/cover.jpg',
      tracks,
    }),
  )
  const router = await createTestRouter(
    [{ path: '/album/:albumId', component: AlbumDetailView }],
    '/album/42',
  )
  const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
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

const insertedUrls = (): readonly (readonly string[])[] =>
  vi.mocked(insertAndPlay).mock.calls.map(([urls]) => urls)

describe('AlbumDetailView — a tap on a track row', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(getPlaybackStatus).mockResolvedValue(
      ok({ status: 'stopped', currentTime: 0, queuePreview: [] }),
    )
    vi.mocked(insertAndPlay).mockResolvedValue(ok(undefined))
    vi.mocked(addToQueue).mockResolvedValue(ok(undefined))
  })

  it('on the second of four tracks inserts tracks two to four in order', async () => {
    const wrapper = await mountAlbum()

    await clickRow(wrapper, 1)
    await flushPromises()

    expect(insertedUrls()).toEqual([[urlOf(2), urlOf(3), urlOf(4)]])
    expect(playAlbum).not.toHaveBeenCalled()
  })

  it('on the last track inserts only that track', async () => {
    const wrapper = await mountAlbum()

    await clickRow(wrapper, 3)
    await flushPromises()

    expect(insertedUrls()).toEqual([[urlOf(4)]])
  })

  it('makes the tapped track the current one and marks only its row', async () => {
    const wrapper = await mountAlbum()

    await clickRow(wrapper, 1)
    await flushPromises()

    expect(usePlaybackStore().currentTrack).toEqual({
      id: 'id-2',
      title: 'Title 2',
      artist: 'Artist 2',
      album: 'Mezzanine',
      url: urlOf(2),
      duration: 62,
      source: 'local',
      audioQuality: undefined,
      coverArtUrl: 'http://lms/cover.jpg',
    })
    expect(
      wrapper
        .findAll('[data-testid="track-row-play"]')
        .map((row) => row.attributes('aria-current')),
    ).toEqual([undefined, 'true', undefined, undefined])
  })

  it('plays from the tapped track with url-less tracks before and behind it', async () => {
    const wrapper = await mountAlbum([
      makeTrack(1),
      makeTrack(2, { url: '' }),
      makeTrack(3),
      makeTrack(4, { url: '' }),
      makeTrack(5),
    ])

    await clickRow(wrapper, 1)
    await clickRow(wrapper, 2)
    await flushPromises()

    expect(insertedUrls()).toEqual([[urlOf(3), urlOf(5)]])
    expect(usePlaybackStore().currentTrack?.title).toBe('Title 3')
    const disabledStates = (testid: string): readonly boolean[] =>
      wrapper
        .findAll(`[data-testid="${testid}"]`)
        .map((button) => button.attributes('disabled') !== undefined)
    expect(disabledStates('track-row-play')).toEqual([false, true, false, true, false])
    expect(disabledStates('track-row-menu')).toEqual([false, true, false, true, false])
  })

  it.each([
    { status: 'playing', calls: { insert: 0, pause: 1, resume: 0 } },
    { status: 'paused', calls: { insert: 0, pause: 0, resume: 1 } },
  ] as const)('on the $status track sends $calls', async ({ status, calls }) => {
    reportFromLms(status, urlOf(2))
    const wrapper = await mountAlbum()

    await clickRow(wrapper, 1)
    await flushPromises()

    expect({
      insert: vi.mocked(insertAndPlay).mock.calls.length,
      pause: vi.mocked(pausePlayback).mock.calls.length,
      resume: vi.mocked(resumePlayback).mock.calls.length,
    }).toEqual(calls)
  })

  it('marks only the tapped row as pending and ignores every further tap', async () => {
    const held = createDeferred<Result<void, PlaybackApiError>>()
    vi.mocked(insertAndPlay).mockReturnValueOnce(held.promise)
    const wrapper = await mountAlbum()
    const busyRows = (): readonly (string | undefined)[] =>
      wrapper.findAll('[data-testid="track-row-play"]').map((row) => row.attributes('aria-busy'))

    await clickRow(wrapper, 1)
    await clickRow(wrapper, 1)
    await clickRow(wrapper, 2)

    expect(insertedUrls()).toEqual([[urlOf(2), urlOf(3), urlOf(4)]])
    expect(busyRows()).toEqual([undefined, 'true', undefined, undefined])

    held.resolve(ok(undefined))
    await flushPromises()
    expect(busyRows()).toEqual([undefined, undefined, undefined, undefined])
  })

  it('leaves no row marked or pending when the insert fails', async () => {
    vi.mocked(insertAndPlay).mockResolvedValue(err({ type: 'NETWORK_ERROR', message: 'refused' }))
    const wrapper = await mountAlbum()

    await clickRow(wrapper, 1)
    await flushPromises()

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
    expect(wrapper.find('[aria-current="true"]').exists()).toBe(false)
    expect(usePlaybackStore().error).toBe('Play: no connection')
  })

  it.each([
    { outcome: 'success', result: ok(undefined), ms: 1500 },
    {
      outcome: 'error',
      result: err({ type: 'NETWORK_ERROR' as const, message: 'refused' }),
      ms: 2000,
    },
  ])(
    '"Add to end of queue" queues only its track and shows $outcome on that row',
    async ({ outcome, result, ms }) => {
      vi.mocked(addToQueue).mockResolvedValue(result)
      const wrapper = await mountAlbum()
      vi.useFakeTimers()
      const rowsShowing = (): readonly boolean[] =>
        wrapper
          .findAll('[data-testid="track-row"]')
          .map((row) => row.find(`[data-testid="queue-menu-${outcome}"]`).exists())

      try {
        await chooseFromQueueMenu(
          wrapper.findAll('[data-testid="track-row-menu"]')[2],
          'add-to-end',
        )
        await flushPromises()

        expect(vi.mocked(addToQueue).mock.calls).toEqual([[urlOf(3)]])
        expect(insertAndPlay).not.toHaveBeenCalled()
        expect(rowsShowing()).toEqual([false, false, true, false])

        await vi.advanceTimersByTimeAsync(ms)
        expect(rowsShowing()).toEqual([false, false, false, false])
      } finally {
        vi.useRealTimers()
      }
    },
  )

  it('"Play album" uses the replacing endpoint and inserts nothing', async () => {
    const wrapper = await mountAlbum()

    await wrapper.get('[data-testid="play-album-button"]').trigger('click')
    await flushPromises()

    expect(vi.mocked(playAlbum).mock.calls).toEqual([['42']])
    expect(insertAndPlay).not.toHaveBeenCalled()
  })

  it('renders an ordered list with number, artist, duration and measured quality', async () => {
    const audioQuality = {
      format: 'FLAC',
      bitrate: 1411000,
      sampleRate: 96000,
      bitDepth: 24,
      lossless: true,
    } as const
    const wrapper = await mountAlbum([makeTrack(7, { audioQuality }), makeTrack(8)])

    const list = wrapper.get('[data-testid="tracklist"]')
    expect(list.element.tagName).toBe('OL')
    expect([...list.element.children].map(({ tagName }) => tagName)).toEqual(['LI', 'LI'])
    const textsOf = (testid: string): readonly string[] =>
      wrapper.findAll(`[data-testid="${testid}"]`).map((element) => element.text())
    expect(textsOf('track-row-number')).toEqual(['7', '8'])
    expect(textsOf('track-row-subline')).toEqual(['Artist 7', 'Artist 8'])
    expect(textsOf('track-row-duration')).toEqual(['1:07', '1:08'])
    expect(textsOf('quality-badge')).toEqual(['FLAC 24/96'])
  })

  it.each([
    { language: 'en', action: 'Pause', queue: 'More options for Title 1' },
    { language: 'de', action: 'Pause', queue: 'Weitere Optionen für Title 1' },
  ] as const)('labels the playing row in $language', async ({ language, action, queue }) => {
    setupTestEnv().setLanguage(language)
    reportFromLms('playing', urlOf(1))
    const wrapper = await mountAlbum()
    const row = wrapper.get('[data-testid="track-row"]')

    expect(row.get('[data-testid="track-row-action"]').text()).toBe(action)
    expect(row.get('[data-testid="track-row-menu"]').attributes('aria-label')).toBe(queue)
  })

  describe('on a Tidal search album', () => {
    const mountTidalSearchAlbum = async (): Promise<VueWrapper> => {
      const router = await createTestRouter(
        [{ path: '/album/tidal-search', name: 'tidal-search-album', component: AlbumDetailView }],
        '/album/tidal-search?title=OK+Computer&artist=Radiohead',
      )
      window.history.replaceState(
        {
          ...window.history.state,
          trackUrls: ['tidal://1.flc', 'tidal://2.flc', 'tidal://3.flc'],
          trackTitles: ['Airbag', 'Paranoid Android', 'Let Down'],
        },
        '',
      )
      const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
      await flushPromises()
      return wrapper
    }

    it('inserts from the tapped track on and credits the album artist', async () => {
      const wrapper = await mountTidalSearchAlbum()

      await clickRow(wrapper, 1)
      await flushPromises()

      expect(insertedUrls()).toEqual([['tidal://2.flc', 'tidal://3.flc']])
      expect(usePlaybackStore().currentTrack).toMatchObject({
        title: 'Paranoid Android',
        artist: 'Radiohead',
        album: 'OK Computer',
        source: 'tidal',
      })
    })

    it('"Play album" sends the whole album to the replacing endpoint', async () => {
      const wrapper = await mountTidalSearchAlbum()

      await wrapper.get('[data-testid="play-album-button"]').trigger('click')
      await flushPromises()

      expect(vi.mocked(playTidalSearchAlbum).mock.calls).toEqual([
        ['OK Computer', 'Radiohead', ['tidal://1.flc', 'tidal://2.flc', 'tidal://3.flc']],
      ])
      expect(insertAndPlay).not.toHaveBeenCalled()
    })
  })
})
