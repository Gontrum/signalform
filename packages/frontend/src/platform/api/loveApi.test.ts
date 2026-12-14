import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { loveTrack, unloveTrack } from './loveApi'
import { SELECTED_USER_KEY, USER_HEADER_NAME } from './userHeader'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>>()

describe('loveApi', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('loveTrack', () => {
    it('sends POST /api/love with artist and track and returns true on success', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 204 })

      const result = await loveTrack('Radiohead', 'Reckoner')

      expect(result).toBe(true)
      const [url, init] = fetchMock.mock.calls[0] ?? []
      expect(String(url)).toMatch(/\/api\/love$/)
      expect(init?.method).toBe('POST')
      expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
      expect(init?.body).toBe(JSON.stringify({ artist: 'Radiohead', track: 'Reckoner' }))
    })

    it('returns false on 400', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 })

      expect(await loveTrack('Radiohead', 'Reckoner')).toBe(false)
    })

    it('returns false on 502', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 502 })

      expect(await loveTrack('Radiohead', 'Reckoner')).toBe(false)
    })

    it('returns false when fetch throws', async () => {
      fetchMock.mockRejectedValue(new Error('Connection refused'))

      expect(await loveTrack('Radiohead', 'Reckoner')).toBe(false)
    })
  })

  describe('unloveTrack', () => {
    it('sends DELETE /api/love with artist and track and returns true on success', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 204 })

      const result = await unloveTrack('Radiohead', 'Reckoner')

      expect(result).toBe(true)
      const [url, init] = fetchMock.mock.calls[0] ?? []
      expect(String(url)).toMatch(/\/api\/love$/)
      expect(init?.method).toBe('DELETE')
      expect(init?.body).toBe(JSON.stringify({ artist: 'Radiohead', track: 'Reckoner' }))
    })

    it('returns false on 502', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 502 })

      expect(await unloveTrack('Radiohead', 'Reckoner')).toBe(false)
    })

    it('returns false when fetch throws', async () => {
      fetchMock.mockRejectedValue(new Error('timeout'))

      expect(await unloveTrack('Radiohead', 'Reckoner')).toBe(false)
    })
  })

  describe('selected-user header', () => {
    afterEach(() => {
      localStorage.clear()
    })

    it('sends the selected profile id on love and unlove', async () => {
      localStorage.setItem(SELECTED_USER_KEY, 'u2')
      fetchMock.mockResolvedValue({ ok: true, status: 204 })

      await loveTrack('Radiohead', 'Reckoner')
      await unloveTrack('Radiohead', 'Reckoner')

      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get(USER_HEADER_NAME)).toBe('u2')
      expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get(USER_HEADER_NAME)).toBe('u2')
      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Content-Type')).toBe(
        'application/json',
      )
    })

    it('sends no user header when no profile is selected', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 204 })

      await loveTrack('Radiohead', 'Reckoner')

      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get(USER_HEADER_NAME)).toBeNull()
    })
  })
})
