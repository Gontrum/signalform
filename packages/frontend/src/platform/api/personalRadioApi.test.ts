import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { startPersonalRadio } from './personalRadioApi'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>>()

describe('personalRadioApi', () => {
  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe('startPersonalRadio', () => {
    it('sends POST and returns the parsed result on success', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ tracksAdded: 12, seedArtists: ['Radiohead', 'Portishead'] }),
      })

      const result = await startPersonalRadio()

      expect(result).toEqual({ tracksAdded: 12, seedArtists: ['Radiohead', 'Portishead'] })

      const fetchCall = fetchMock.mock.calls[0]
      expect(fetchCall?.[0]).toContain('/api/personal-radio/start')
      expect(fetchCall?.[1]?.method).toBe('POST')
    })

    it('returns null on http error', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 })

      expect(await startPersonalRadio()).toBeNull()
    })

    it('returns null when the response shape does not match the schema', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ wrong: 'shape' }),
      })

      expect(await startPersonalRadio()).toBeNull()
    })
  })
})
