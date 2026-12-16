import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@signalform/shared'
import { setupTestEnv } from '@/test-utils'
import { insertAndPlay, nextTrack, setVolume } from '@/platform/api/playbackApi'
import { usePlaybackStore } from './usePlaybackStore'

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return { ...(await mockPlaybackApiModule()), nextTrack: vi.fn() }
})

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: (): Record<string, unknown> => ({
    on: vi.fn(),
    subscribe: vi.fn(),
    onReconnect: vi.fn(),
  }),
}))

const NEXT_ERROR = 'Could not skip to next track - cannot connect to server'
const PLAY_ERROR = 'Could not start playback - cannot connect to server'
const VOLUME_ERROR = 'Could not change volume - cannot connect to server'

const networkError = err({ type: 'NETWORK_ERROR' as const, message: 'offline' })

const track = {
  id: 'a',
  title: 'Title',
  artist: 'Artist',
  album: 'Album',
  url: 'file:///music/a.flac',
}

describe('usePlaybackStore error expiry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setupTestEnv()
    vi.mocked(nextTrack).mockResolvedValue(networkError)
    vi.mocked(insertAndPlay).mockResolvedValue(networkError)
    vi.mocked(setVolume).mockResolvedValue(networkError)
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('keeps the error for 4999 ms and drops it at 5000 ms', async () => {
    const store = usePlaybackStore()
    await store.skipToNext()

    await vi.advanceTimersByTimeAsync(4999)
    expect(store.error).toBe(NEXT_ERROR)

    await vi.advanceTimersByTimeAsync(1)
    expect(store.error).toBeNull()
  })

  it('gives a second error the full 5 s', async () => {
    const store = usePlaybackStore()
    await store.skipToNext()
    await vi.advanceTimersByTimeAsync(3000)
    await store.play(track)

    await vi.advanceTimersByTimeAsync(4999)
    expect(store.error).toBe(PLAY_ERROR)

    await vi.advanceTimersByTimeAsync(1)
    expect(store.error).toBeNull()
  })

  it('restarts for a repeated identical error that was never cleared in between', async () => {
    const store = usePlaybackStore()
    await store.setVolume(30)
    await vi.advanceTimersByTimeAsync(3000)
    await store.setVolume(40)

    await vi.advanceTimersByTimeAsync(4999)
    expect(store.error).toBe(VOLUME_ERROR)

    await vi.advanceTimersByTimeAsync(1)
    expect(store.error).toBeNull()
  })

  it('does not cut a new error short after a manual clear', async () => {
    const store = usePlaybackStore()
    await store.skipToNext()
    await vi.advanceTimersByTimeAsync(3000)
    store.clearError()
    expect(store.error).toBeNull()
    await vi.advanceTimersByTimeAsync(1000)
    await store.skipToNext()

    await vi.advanceTimersByTimeAsync(4999)
    expect(store.error).toBe(NEXT_ERROR)

    await vi.advanceTimersByTimeAsync(1)
    expect(store.error).toBeNull()
  })

  it('leaves no timer behind once the error is cleared', async () => {
    const store = usePlaybackStore()
    await store.skipToNext()
    expect(vi.getTimerCount()).toBe(1)

    store.clearError()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels the expiry when the next attempt succeeds', async () => {
    const store = usePlaybackStore()
    await store.skipToNext()
    vi.mocked(nextTrack).mockResolvedValue(ok(undefined))

    await store.skipToNext()

    expect(store.error).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
