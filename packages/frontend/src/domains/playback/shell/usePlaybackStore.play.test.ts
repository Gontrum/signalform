import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@signalform/shared'
import { setupTestEnv } from '@/test-utils'
import { getPlaybackStatus, insertAndPlay } from '@/platform/api/playbackApi'
import type { TrackInfo } from '@/domains/playback/core/types'
import { usePlaybackStore } from './usePlaybackStore'

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return mockPlaybackApiModule()
})

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: (): Record<string, unknown> => ({
    on: vi.fn(),
    subscribe: vi.fn(),
    onReconnect: vi.fn(),
  }),
}))

const makeTrack = (id: string): TrackInfo => ({
  id,
  title: `Title ${id}`,
  artist: 'Artist',
  album: 'Album',
  url: `file:///music/${id}.flac`,
  source: 'local',
})

describe('usePlaybackStore play', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(getPlaybackStatus).mockResolvedValue(
      err({ type: 'NETWORK_ERROR', message: 'offline' }),
    )
    vi.mocked(insertAndPlay).mockResolvedValue(ok(undefined))
  })

  it('inserts only the url of the track and makes it the current track', async () => {
    const store = usePlaybackStore()

    await store.play(makeTrack('a'))

    expect(vi.mocked(insertAndPlay).mock.calls).toEqual([[['file:///music/a.flac']]])
    expect(store.currentTrack).toEqual(makeTrack('a'))
    expect(store.isPlaying).toBe(true)
    expect(store.isLoading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('inserts the following urls behind the track, which alone becomes the current one', async () => {
    const store = usePlaybackStore()

    await store.play(makeTrack('b'), ['file:///music/c.flac', 'file:///music/a.flac'])

    expect(vi.mocked(insertAndPlay).mock.calls).toEqual([
      [['file:///music/b.flac', 'file:///music/c.flac', 'file:///music/a.flac']],
    ])
    expect(store.currentTrack).toEqual(makeTrack('b'))
  })

  it('keeps the previous track and sets the error when the insert fails', async () => {
    const store = usePlaybackStore()
    await store.play(makeTrack('a'))
    vi.mocked(insertAndPlay).mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 503, message: 'Queue operation failed' }),
    )

    await store.play(makeTrack('b'))

    expect(store.currentTrack).toEqual(makeTrack('a'))
    expect(store.isPlaying).toBe(true)
    expect(store.isLoading).toBe(false)
    expect(store.error).toBe('Could not start playback')
  })

  it('clears the error of a failed attempt on the next successful play', async () => {
    const store = usePlaybackStore()
    vi.mocked(insertAndPlay).mockResolvedValueOnce(
      err({ type: 'NETWORK_ERROR', message: 'offline' }),
    )
    await store.play(makeTrack('a'))
    expect(store.error).not.toBeNull()

    await store.play(makeTrack('b'))

    expect(store.error).toBeNull()
    expect(store.currentTrack).toEqual(makeTrack('b'))
  })
})
