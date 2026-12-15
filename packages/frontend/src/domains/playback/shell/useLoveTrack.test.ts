import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { effectScope, nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'

const { mockSubscribe, mockOn, mockOnReconnect } = vi.hoisted(() => ({
  mockSubscribe: vi.fn(),
  mockOn: vi.fn(),
  mockOnReconnect: vi.fn(),
}))

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: (): {
    readonly on: typeof mockOn
    readonly subscribe: typeof mockSubscribe
    readonly onReconnect: typeof mockOnReconnect
  } => ({
    on: mockOn,
    subscribe: mockSubscribe,
    onReconnect: mockOnReconnect,
  }),
}))

vi.mock('@/platform/api/playbackApi', async () => {
  const { ok: okResult } = await import('@signalform/shared')
  return {
    insertAndPlay: vi.fn().mockResolvedValue(okResult(undefined)),
    nextTrack: vi.fn(),
    previousTrack: vi.fn(),
    pausePlayback: vi.fn(),
    resumePlayback: vi.fn(),
    setVolume: vi.fn(),
    getVolume: vi.fn().mockResolvedValue(okResult(50)),
    seek: vi.fn(),
    getCurrentTime: vi.fn().mockResolvedValue(okResult(0)),
    getPlaybackStatus: vi
      .fn()
      .mockResolvedValue(
        okResult({ status: 'stopped', currentTime: 0, currentTrack: null, queuePreview: [] }),
      ),
  }
})

vi.mock('@/platform/api/loveApi', () => ({
  loveTrack: vi.fn(),
  unloveTrack: vi.fn(),
}))

vi.mock('@/platform/api/configApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/configApi')>()
  return { ...actual, getConfig: vi.fn() }
})

// Import AFTER mocks
import { useLoveTrack } from '@/domains/playback/shell/useLoveTrack'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { useUserStore } from '@/domains/user/shell/useUserStore'
import { loveTrack, unloveTrack } from '@/platform/api/loveApi'
import { getConfig, updateConfig } from '@/platform/api/configApi'
import type { MaskedConfig } from '@/platform/api/configApi'

const mockLoveTrack = vi.mocked(loveTrack)
const mockUnloveTrack = vi.mocked(unloveTrack)
const mockGetConfig = vi.mocked(getConfig)

const makeConfig = (overrides: Partial<MaskedConfig> = {}): MaskedConfig => ({
  lmsHost: 'lms.local',
  lmsPort: 9000,
  playerId: 'aa:bb:cc:dd:ee:ff',
  hasFanartKey: false,
  hasDiscogsToken: false,
  hasListenBrainzToken: false,
  isConfigured: true,
  language: 'en',
  ...overrides,
})

const stubConfigSave = (hasListenBrainzToken: boolean): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => makeConfig({ hasListenBrainzToken }),
    }),
  )
}

const setCurrentTrack = async (id: string): Promise<void> => {
  const playbackStore = usePlaybackStore()
  // Drain the store's initial status sync so it cannot overwrite the patch below.
  await flushPromises()
  playbackStore.$patch({
    currentTrack: {
      id,
      title: 'Breathe',
      artist: 'Pink Floyd',
      album: 'Dark Side of the Moon',
      url: 'file:///music/breathe.flac',
    },
  })
}

describe('useLoveTrack', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    mockGetConfig.mockResolvedValue(ok(makeConfig({ hasListenBrainzToken: true })))
  })

  it('canLove is true once the config reports a ListenBrainz token', async () => {
    mockGetConfig.mockResolvedValue(ok(makeConfig({ hasListenBrainzToken: true })))

    const { canLove } = useLoveTrack()
    expect(canLove.value).toBe(false)
    await flushPromises()

    expect(canLove.value).toBe(true)
  })

  it('canLove is false without a ListenBrainz token', async () => {
    mockGetConfig.mockResolvedValue(ok(makeConfig({ hasListenBrainzToken: false })))

    const { canLove } = useLoveTrack()
    await flushPromises()

    expect(canLove.value).toBe(false)
  })

  it('canLove stays false when the config cannot be loaded', async () => {
    mockGetConfig.mockResolvedValue(err({ type: 'NETWORK_ERROR', message: 'offline' }))

    const { canLove } = useLoveTrack()
    await flushPromises()

    expect(canLove.value).toBe(false)
  })

  it('becomes true without a reload when a saved config reports a token', async () => {
    mockGetConfig.mockResolvedValue(ok(makeConfig({ hasListenBrainzToken: false })))
    const { canLove } = useLoveTrack()
    await flushPromises()
    expect(canLove.value).toBe(false)

    stubConfigSave(true)
    await updateConfig({ listenBrainzToken: 'secret' })

    expect(canLove.value).toBe(true)
  })

  it('becomes false without a reload when a saved config no longer has a token', async () => {
    const { canLove } = useLoveTrack()
    await flushPromises()
    expect(canLove.value).toBe(true)

    stubConfigSave(false)
    await updateConfig({ listenBrainzUsername: 'someone-else' })

    expect(canLove.value).toBe(false)
  })

  it('keeps the saved value when the initial config read resolves later', async () => {
    let resolveInitial: (value: Awaited<ReturnType<typeof getConfig>>) => void = () => {}
    mockGetConfig.mockReturnValue(
      new Promise((resolve) => {
        resolveInitial = resolve
      }),
    )
    const { canLove } = useLoveTrack()

    stubConfigSave(true)
    await updateConfig({ listenBrainzToken: 'secret' })
    resolveInitial(ok(makeConfig({ hasListenBrainzToken: false })))
    await flushPromises()

    expect(canLove.value).toBe(true)
  })

  it('stops following saves once its scope is disposed', async () => {
    mockGetConfig.mockResolvedValue(ok(makeConfig({ hasListenBrainzToken: false })))
    const scope = effectScope()
    const result = scope.run(() => useLoveTrack())
    await flushPromises()
    scope.stop()

    stubConfigSave(true)
    await updateConfig({ listenBrainzToken: 'secret' })

    expect(result?.canLove.value).toBe(false)
  })

  it('toggleLove loves the current track and sets isLoved', async () => {
    mockLoveTrack.mockResolvedValue(true)
    await setCurrentTrack('1')

    const { isLoved, toggleLove } = useLoveTrack()
    await toggleLove()

    expect(mockLoveTrack).toHaveBeenCalledWith('Pink Floyd', 'Breathe')
    expect(isLoved.value).toBe(true)
  })

  it('toggleLove unloves an already loved track', async () => {
    mockLoveTrack.mockResolvedValue(true)
    mockUnloveTrack.mockResolvedValue(true)
    await setCurrentTrack('1')

    const { isLoved, toggleLove } = useLoveTrack()
    await toggleLove()
    await toggleLove()

    expect(mockUnloveTrack).toHaveBeenCalledWith('Pink Floyd', 'Breathe')
    expect(isLoved.value).toBe(false)
  })

  it('reverts isLoved when the love request fails', async () => {
    mockLoveTrack.mockResolvedValue(false)
    await setCurrentTrack('1')

    const { isLoved, toggleLove } = useLoveTrack()
    await toggleLove()

    expect(isLoved.value).toBe(false)
  })

  it('does nothing when no track is playing', async () => {
    const { toggleLove } = useLoveTrack()
    await toggleLove()

    expect(mockLoveTrack).not.toHaveBeenCalled()
    expect(mockUnloveTrack).not.toHaveBeenCalled()
  })

  it('resets isLoved when the track changes', async () => {
    mockLoveTrack.mockResolvedValue(true)
    await setCurrentTrack('1')

    const { isLoved, toggleLove } = useLoveTrack()
    await toggleLove()
    expect(isLoved.value).toBe(true)

    await setCurrentTrack('2')
    await nextTick()

    expect(isLoved.value).toBe(false)
  })
})

describe('useLoveTrack — per-profile ListenBrainz account', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('canLove is false when the selected profile of two has no token although the global one has', async () => {
    mockGetConfig.mockResolvedValue(ok(makeConfig({ hasListenBrainzToken: true })))
    const userStore = useUserStore()
    userStore.$patch({
      users: [
        { id: 'u1', name: 'Ada', listenBrainzUsername: 'ada_lb', hasListenBrainzToken: true },
        { id: 'u2', name: 'Ben', hasListenBrainzToken: false },
      ],
      selectedUserId: 'u2',
    })

    const { canLove } = useLoveTrack()
    await flushPromises()

    expect(canLove.value).toBe(false)
  })

  it('canLove is true when the selected profile has its own token and the global one has none', async () => {
    mockGetConfig.mockResolvedValue(ok(makeConfig({ hasListenBrainzToken: false })))
    const userStore = useUserStore()
    userStore.$patch({
      users: [
        { id: 'u1', name: 'Ada', listenBrainzUsername: 'ada_lb', hasListenBrainzToken: true },
        { id: 'u2', name: 'Ben', hasListenBrainzToken: false },
      ],
      selectedUserId: 'u1',
    })

    const { canLove } = useLoveTrack()
    await flushPromises()

    expect(canLove.value).toBe(true)
  })
})
