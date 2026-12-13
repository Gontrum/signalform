import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { startLovedRadio } from './lovedRadioApi'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>>()

describe('lovedRadioApi', () => {
  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe('startLovedRadio', () => {
    it('sends POST to /api/loved-radio/start and returns the parsed result on success', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ tracksAdded: 7 }),
      })

      const result = await startLovedRadio()

      expect(result).toEqual({ tracksAdded: 7 })

      const fetchCall = fetchMock.mock.calls[0]
      expect(fetchCall?.[0]).toContain('/api/loved-radio/start')
      expect(fetchCall?.[1]?.method).toBe('POST')
    })

    it('returns null on http error', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 })

      expect(await startLovedRadio()).toBeNull()
    })

    it('returns null when the response shape does not match the schema', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ wrong: 'shape' }),
      })

      expect(await startLovedRadio()).toBeNull()
    })
  })
})
