import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { RepeatMode, ShuffleMode } from '@signalform/shared'
import {
  setShuffleMode,
  setRepeatMode,
  getPlaybackStatus,
  playAlbum,
  insertAndPlay,
} from './playbackApi'
import { SELECTED_USER_KEY, USER_HEADER_NAME } from './userHeader'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>>()

const readBody = (): unknown => JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))

describe('playbackApi', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('insertAndPlay', () => {
    const trackUrls = ['file:///music/b.flac', 'tidal://1.flc'] as const

    it('POSTs the track urls in order to /api/queue/insert-and-play', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

      await insertAndPlay(trackUrls)

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const fetchCall = fetchMock.mock.calls[0]
      expect(new URL(String(fetchCall?.[0])).pathname).toBe('/api/queue/insert-and-play')
      expect(fetchCall?.[1]?.method).toBe('POST')
      expect(new Headers(fetchCall?.[1]?.headers).get('Content-Type')).toBe('application/json')
      expect(readBody()).toEqual({ trackUrls: ['file:///music/b.flac', 'tidal://1.flc'] })
    })

    it('succeeds without a value on 200 with a queue projection', async () => {
      fetchMock.mockResolvedValue(
        Response.json({ tracks: [], radioModeActive: false, radioBoundaryIndex: null }),
      )

      expect(await insertAndPlay(trackUrls)).toEqual({ ok: true, value: undefined })
    })

    it('succeeds without a value on 204', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

      expect(await insertAndPlay(trackUrls)).toEqual({ ok: true, value: undefined })
    })

    it('returns a VALIDATION_ERROR with the server message on 400', async () => {
      fetchMock.mockResolvedValue(
        Response.json(
          { message: 'trackUrls must be an array', code: 'INVALID_INPUT' },
          { status: 400 },
        ),
      )

      expect(await insertAndPlay([])).toEqual({
        ok: false,
        error: { type: 'VALIDATION_ERROR', status: 400, message: 'trackUrls must be an array' },
      })
    })

    it('returns a SERVER_ERROR with the fallback message on 503 without a body', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 503 }))

      expect(await insertAndPlay(trackUrls)).toEqual({
        ok: false,
        error: { type: 'SERVER_ERROR', status: 503, message: 'Playback failed: HTTP 503' },
      })
    })

    it('aborts after 15 seconds and returns a TIMEOUT_ERROR', async () => {
      const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
      fetchMock.mockRejectedValue(new DOMException('signal timed out', 'TimeoutError'))

      const result = await insertAndPlay(trackUrls)

      expect(timeoutSpy).toHaveBeenCalledWith(15000)
      expect(result).toEqual({
        ok: false,
        error: { type: 'TIMEOUT_ERROR', message: 'Playback request timed out (15s)' },
      })
    })

    it('returns a NETWORK_ERROR when fetch throws', async () => {
      fetchMock.mockRejectedValue(new Error('Connection refused'))

      expect(await insertAndPlay(trackUrls)).toEqual({
        ok: false,
        error: { type: 'NETWORK_ERROR', message: 'Connection refused' },
      })
    })
  })

  describe('setShuffleMode', () => {
    it('POSTs the mode as JSON to /api/playback/shuffle', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200 })

      const result = await setShuffleMode('songs')

      expect(result.ok).toBe(true)

      const fetchCall = fetchMock.mock.calls[0]
      expect(String(fetchCall?.[0])).toContain('/api/playback/shuffle')
      expect(String(fetchCall?.[0])).not.toContain('/api/playback/repeat')
      expect(fetchCall?.[1]?.method).toBe('POST')
      expect(new Headers(fetchCall?.[1]?.headers).get('Content-Type')).toBe('application/json')
    })

    // Each mode asserted on its own: a swapped or hard-coded mapping in the
    // request body would still produce a valid-looking POST otherwise.
    it.each<ShuffleMode>(['off', 'songs', 'albums'])(
      'sends %s through unchanged in the body',
      async (mode) => {
        fetchMock.mockResolvedValue({ ok: true, status: 200 })

        await setShuffleMode(mode)

        expect(readBody()).toEqual({ mode })
      },
    )

    it('returns a VALIDATION_ERROR on http 400', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: 'VALIDATION_ERROR' }),
      })

      const result = await setShuffleMode('albums')

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.type).toBe('VALIDATION_ERROR')
      }
    })

    it('returns a SERVER_ERROR when LMS is unreachable (503)', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ error: 'Cannot connect to music server' }),
      })

      const result = await setShuffleMode('songs')

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.type).toBe('SERVER_ERROR')
      }
    })

    it('returns a NETWORK_ERROR when fetch throws', async () => {
      fetchMock.mockRejectedValue(new Error('Connection refused'))

      const result = await setShuffleMode('songs')

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.type).toBe('NETWORK_ERROR')
      }
    })
  })

  describe('setRepeatMode', () => {
    it('POSTs the mode as JSON to /api/playback/repeat', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200 })

      const result = await setRepeatMode('playlist')

      expect(result.ok).toBe(true)

      const fetchCall = fetchMock.mock.calls[0]
      expect(String(fetchCall?.[0])).toContain('/api/playback/repeat')
      expect(String(fetchCall?.[0])).not.toContain('/api/playback/shuffle')
      expect(fetchCall?.[1]?.method).toBe('POST')
      expect(new Headers(fetchCall?.[1]?.headers).get('Content-Type')).toBe('application/json')
    })

    it.each<RepeatMode>(['off', 'track', 'playlist'])(
      'sends %s through unchanged in the body',
      async (mode) => {
        fetchMock.mockResolvedValue({ ok: true, status: 200 })

        await setRepeatMode(mode)

        expect(readBody()).toEqual({ mode })
      },
    )

    it('returns a VALIDATION_ERROR on http 400', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: 'VALIDATION_ERROR' }),
      })

      const result = await setRepeatMode('track')

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.type).toBe('VALIDATION_ERROR')
      }
    })

    it('returns a SERVER_ERROR when LMS is unreachable (503)', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ error: 'Cannot connect to music server' }),
      })

      const result = await setRepeatMode('playlist')

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.type).toBe('SERVER_ERROR')
      }
    })

    it('returns a NETWORK_ERROR when fetch throws', async () => {
      fetchMock.mockRejectedValue(new Error('Connection refused'))

      const result = await setRepeatMode('track')

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.type).toBe('NETWORK_ERROR')
      }
    })
  })

  describe('getPlaybackStatus', () => {
    it('parses shuffle and repeat from the status body', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 'playing',
          currentTime: 12,
          queuePreview: [],
          shuffle: 'albums',
          repeat: 'track',
        }),
      })

      const result = await getPlaybackStatus()

      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.value.shuffle).toBe('albums')
        expect(result.value.repeat).toBe('track')
      }
    })

    it('still parses a status without the mode fields', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ status: 'paused', currentTime: 0, queuePreview: [] }),
      })

      const result = await getPlaybackStatus()

      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.value.shuffle).toBeUndefined()
        expect(result.value.repeat).toBeUndefined()
      }
    })

    it('rejects a status carrying a mode the app does not know', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 'playing',
          currentTime: 0,
          queuePreview: [],
          shuffle: 'sideways',
        }),
      })

      const result = await getPlaybackStatus()

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.type).toBe('PARSE_ERROR')
      }
    })
  })

  describe('selected-user header', () => {
    afterEach(() => {
      localStorage.clear()
    })

    it('sends the selected profile id when starting playback', async () => {
      localStorage.setItem(SELECTED_USER_KEY, 'u2')
      fetchMock.mockResolvedValue({ ok: true, status: 204 })

      await playAlbum('album-1')

      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get(USER_HEADER_NAME)).toBe('u2')
    })
  })
})
