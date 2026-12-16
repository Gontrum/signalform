import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { err } from '@signalform/shared'
import { setupTestEnv } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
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

type PlaybackStore = ReturnType<typeof usePlaybackStore>

type ErrorCase = {
  readonly name: string
  readonly fail: (store: PlaybackStore) => void | Promise<void>
  readonly en: string
  readonly de: string
}

const serverTimeout = err({
  type: 'SERVER_ERROR' as const,
  status: 503,
  message: 'Music server did not respond in time. Please try again.',
})

const track = {
  id: 'a',
  title: 'Title',
  artist: 'Artist',
  album: 'Album',
  url: 'file:///music/a.flac',
}

const cases: readonly ErrorCase[] = [
  {
    name: 'a failing skip',
    fail: (store) => store.skipToNext(),
    en: 'Next: server not responding',
    de: 'Weiter: Server antwortet nicht',
  },
  {
    name: 'a failing play',
    fail: (store) => store.play(track),
    en: 'Play: server not responding',
    de: 'Abspielen: Server antwortet nicht',
  },
  {
    name: 'an optimistic volume out of range',
    fail: (store) => store.setVolumeOptimistic(101),
    en: 'Volume: must be 0 to 100',
    de: 'Lautstärke: nur 0 bis 100 möglich',
  },
  {
    name: 'a volume out of range',
    fail: (store) => store.setVolume(-1),
    en: 'Volume: must be 0 to 100',
    de: 'Lautstärke: nur 0 bis 100 möglich',
  },
  {
    name: 'a seek without a known duration',
    fail: (store) => store.seekToPosition(10),
    en: 'Seek: track length unknown',
    de: 'Spulen: Titellänge unbekannt',
  },
  {
    name: 'a seek past the end',
    fail: (store): Promise<void> => {
      store.setTrackDuration(180)
      return store.seekToPosition(181)
    },
    en: 'Seek: position outside the track',
    de: 'Spulen: Position außerhalb des Titels',
  },
]

describe('usePlaybackStore error language', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(nextTrack).mockResolvedValue(serverTimeout)
    vi.mocked(insertAndPlay).mockResolvedValue(serverTimeout)
    vi.mocked(setVolume).mockClear()
  })

  afterEach(() => {
    usePlaybackStore().clearError()
  })

  it.each(cases)('reports $name in English and German', async ({ fail, en, de }) => {
    const store = usePlaybackStore()

    useI18nStore().setLanguage('en')
    await fail(store)
    expect(store.error).toBe(en)

    useI18nStore().setLanguage('de')
    await fail(store)
    expect(store.error).toBe(de)
  })

  it('sends no request for a volume out of range', async () => {
    await usePlaybackStore().setVolume(101)

    expect(setVolume).not.toHaveBeenCalled()
  })
})
