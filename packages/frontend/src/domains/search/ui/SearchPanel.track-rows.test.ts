import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok, type Result } from '@signalform/shared'
import SearchPanel from './SearchPanel.vue'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import {
  getPlaybackStatus,
  insertAndPlay,
  pausePlayback,
  resumePlayback,
  type PlaybackApiError,
} from '@/platform/api/playbackApi'

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () => ok({ albums: [], hasMore: false })),
}))
vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  const { ok } = await import('@signalform/shared')
  return {
    ...(await mockPlaybackApiModule()),
    playAlbum: vi.fn(),
    pausePlayback: vi.fn().mockResolvedValue(ok(undefined)),
    resumePlayback: vi.fn().mockResolvedValue(ok(undefined)),
  }
})

vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn(),
  searchTags: vi.fn(async () => []),
}))
vi.mock('@/platform/api/configApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getConfig: vi.fn().mockResolvedValue(ok({ personalRadioEnabled: false })) }
})

vi.mock('@/platform/api/searchApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    fetchAutocomplete: vi.fn().mockResolvedValue(ok({ suggestions: [], query: '' })),
    fetchFullResults: vi.fn().mockResolvedValue(
      ok({
        tracks: [
          {
            id: 'tidal://222.flc',
            title: 'Angel',
            artist: 'Massive Attack',
            album: 'Mezzanine',
            source: 'tidal',
            url: 'tidal://222.flc',
          },
        ],
        albums: [],
        artists: [],
        tags: [],
        query: 'angel',
        totalResults: 1,
      }),
    ),
  }
})

const reportFromLms = (status: 'playing' | 'paused' | 'stopped'): void => {
  vi.mocked(getPlaybackStatus).mockResolvedValue(
    ok({
      status,
      currentTime: 0,
      queuePreview: [],
      ...(status === 'stopped'
        ? {}
        : {
            currentTrack: {
              id: '4711',
              title: 'Angel',
              artist: 'Massive Attack',
              album: 'Mezzanine',
              url: 'tidal://222.flc',
              source: 'tidal' as const,
            },
          }),
    }),
  )
}

const mountPanel = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [{ path: '/', component: { template: '<div />' } }],
    '/?q=angel&full=true',
  )
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const clickRow = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="track-row-play"]').trigger('click')
}

const playbackCalls = (): Readonly<Record<string, number>> => ({
  insert: vi.mocked(insertAndPlay).mock.calls.length,
  pause: vi.mocked(pausePlayback).mock.calls.length,
  resume: vi.mocked(resumePlayback).mock.calls.length,
})

describe('SearchPanel — a tap on a track row', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
  })

  it('pauses the playing track and resumes it on the next tap without inserting it', async () => {
    reportFromLms('playing')
    const wrapper = await mountPanel()

    await clickRow(wrapper)
    await flushPromises()
    expect(playbackCalls()).toEqual({ insert: 0, pause: 1, resume: 0 })

    await clickRow(wrapper)
    await flushPromises()
    expect(playbackCalls()).toEqual({ insert: 0, pause: 1, resume: 1 })
  })

  it('resumes a track LMS reports as paused and inserts nothing', async () => {
    reportFromLms('paused')
    const wrapper = await mountPanel()

    await clickRow(wrapper)
    await flushPromises()

    expect(playbackCalls()).toEqual({ insert: 0, pause: 0, resume: 1 })
  })

  it('sends one play for two taps and marks the row once it plays', async () => {
    reportFromLms('stopped')
    const pending = createDeferred<Result<void, PlaybackApiError>>()
    vi.mocked(insertAndPlay).mockReturnValueOnce(pending.promise)
    const wrapper = await mountPanel()

    await clickRow(wrapper)
    await clickRow(wrapper)

    expect(vi.mocked(insertAndPlay).mock.calls).toEqual([[['tidal://222.flc']]])
    const row = wrapper.get('[data-testid="track-row-play"]')
    expect(row.attributes('aria-current')).toBeUndefined()
    expect(row.attributes('disabled')).toBeUndefined()

    pending.resolve(ok(undefined))
    await flushPromises()

    expect(row.attributes('aria-current')).toBe('true')
    expect(playbackCalls()).toEqual({ insert: 1, pause: 0, resume: 0 })
  })

  it.each([
    { status: 'stopped', call: insertAndPlay, after: { success: 'Pause', failure: 'Play' } },
    { status: 'playing', call: pausePlayback, after: { success: 'Play', failure: 'Pause' } },
    { status: 'paused', call: resumePlayback, after: { success: 'Pause', failure: 'Play' } },
  ] as const)(
    'shows the row as pending after a tap while $status, until success or failure',
    async ({ status, call, after }) => {
      const results = {
        success: ok(undefined),
        failure: err<PlaybackApiError>({ type: 'NETWORK_ERROR', message: 'refused' }),
      }

      const pendingUntil = async (outcome: 'success' | 'failure'): Promise<void> => {
        setupTestEnv()
        reportFromLms(status)
        const held = createDeferred<Result<void, PlaybackApiError>>()
        vi.mocked(call).mockReturnValueOnce(held.promise)
        const wrapper = await mountPanel()
        const row = wrapper.get('[data-testid="track-row-play"]')

        await clickRow(wrapper)
        expect(row.attributes('aria-busy')).toBe('true')
        expect(wrapper.find('[data-testid="track-row-pending"]').exists()).toBe(true)

        held.resolve(results[outcome])
        await flushPromises()

        expect(row.attributes('aria-busy')).toBeUndefined()
        expect(wrapper.find('[data-testid="track-row-pending"]').exists()).toBe(false)
        expect(wrapper.get('[data-testid="track-row-action"]').text()).toBe(after[outcome])
        wrapper.unmount()
      }

      await pendingUntil('success')
      await pendingUntil('failure')
    },
  )
})
