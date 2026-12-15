import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { err, ok, type Result } from '@signalform/shared'
import { createDeferred, setupTestEnv } from '@/test-utils'
import {
  insertAndPlay,
  pausePlayback,
  resumePlayback,
  type PlaybackApiError,
} from '@/platform/api/playbackApi'
import { usePlaybackStore } from './usePlaybackStore'
import { useTrackRowPlayback } from './useTrackRowPlayback'

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  const { ok } = await import('@signalform/shared')
  return {
    ...(await mockPlaybackApiModule()),
    pausePlayback: vi.fn().mockResolvedValue(ok(undefined)),
    resumePlayback: vi.fn().mockResolvedValue(ok(undefined)),
  }
})

const URL = 'tidal://222.flc'
const track = { id: '4711', title: 'Angel', artist: 'Massive Attack', album: 'Mezzanine', url: URL }

const STATES = {
  playing: { currentTrack: track, isPlaying: true, isPaused: false },
  paused: { currentTrack: track, isPlaying: false, isPaused: true },
  stopped: { currentTrack: track, isPlaying: false, isPaused: false },
} as const

const setup = async (
  state: keyof typeof STATES,
): Promise<{
  readonly store: ReturnType<typeof usePlaybackStore>
  readonly rows: ReturnType<typeof useTrackRowPlayback>
}> => {
  const store = usePlaybackStore()
  await flushPromises()
  store.$patch(STATES[state])
  return { store, rows: useTrackRowPlayback() }
}

describe('useTrackRowPlayback', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
  })

  it.each([
    ['playing', 'playing'],
    ['paused', 'paused'],
    ['stopped', undefined],
  ] as const)('reports the row with the current url while %s as %s', async (state, expected) => {
    const { rows } = await setup(state)

    expect(rows.rowState(URL)).toBe(expected)
    expect(rows.rowState('tidal://other.flc')).toBeUndefined()
    expect(rows.rowState('4711')).toBeUndefined()
  })

  it.each([
    { state: 'playing', url: URL, calls: { play: 0, pause: 1, resume: 0 } },
    { state: 'paused', url: URL, calls: { play: 0, pause: 0, resume: 1 } },
    { state: 'stopped', url: URL, calls: { play: 1, pause: 0, resume: 0 } },
    { state: 'playing', url: 'tidal://other.flc', calls: { play: 1, pause: 0, resume: 0 } },
  ] as const)('dispatches a tap on $url while $state', async ({ state, url, calls }) => {
    const { rows } = await setup(state)
    const play = vi.fn()

    rows.tapRow({ key: 'row', url, play })
    await flushPromises()

    expect({
      play: play.mock.calls.length,
      pause: vi.mocked(pausePlayback).mock.calls.length,
      resume: vi.mocked(resumePlayback).mock.calls.length,
    }).toEqual(calls)
  })

  it.each(['playing', 'paused', 'stopped'] as const)(
    'ignores a tap while loading and %s, and marks no row',
    async (state) => {
      const { store, rows } = await setup(state)
      store.$patch({ isLoading: true })
      const play = vi.fn()

      rows.tapRow({ key: 'row', url: URL, play })

      expect(play).not.toHaveBeenCalled()
      expect(pausePlayback).not.toHaveBeenCalled()
      expect(resumePlayback).not.toHaveBeenCalled()
      expect(rows.isRowPending('row')).toBe(false)
    },
  )

  it('marks only the tapped one of two rows with the same url', async () => {
    const { store, rows } = await setup('stopped')
    const held = createDeferred<Result<void, PlaybackApiError>>()
    vi.mocked(insertAndPlay).mockReturnValueOnce(held.promise)

    rows.tapRow({ key: 'second', url: URL, play: () => void store.play(track) })

    expect(rows.isRowPending('first')).toBe(false)
    expect(rows.isRowPending('second')).toBe(true)

    held.resolve(ok(undefined))
    await flushPromises()
    expect(rows.isRowPending('second')).toBe(false)
  })

  it.each([
    { outcome: 'success', result: ok(undefined) },
    {
      outcome: 'failure',
      result: err<PlaybackApiError>({ type: 'NETWORK_ERROR', message: 'refused' }),
    },
  ])('does not revive the row for a later load after $outcome', async ({ result }) => {
    const { store, rows } = await setup('stopped')
    vi.mocked(insertAndPlay).mockResolvedValueOnce(result)
    rows.tapRow({ key: 'row', url: URL, play: () => void store.play(track) })
    expect(rows.isRowPending('row')).toBe(true)
    await flushPromises()

    store.$patch({ isLoading: true })
    await nextTick()

    expect(rows.isRowPending('row')).toBe(false)
  })
})
