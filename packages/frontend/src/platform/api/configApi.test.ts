import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { getConfig, onConfigUpdated, updateConfig } from './configApi'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>>()

describe('configApi', () => {
  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe('getConfig', () => {
    it('returns MaskedConfig on success', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.100',
          lmsPort: 9000,
          playerId: 'aa:bb:cc:dd:ee:ff',
          hasFanartKey: false,
          isConfigured: true,
          language: 'en',
        }),
      })

      const result = await getConfig()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.lmsHost).toBe('192.168.1.100')
      expect(result.value.isConfigured).toBe(true)
    })

    it('returns SERVER_ERROR on non-200', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({}),
      })

      const result = await getConfig()

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.type).toBe('SERVER_ERROR')
    })

    it('returns NETWORK_ERROR on fetch failure', async () => {
      fetchMock.mockRejectedValue(new Error('Connection refused'))

      const result = await getConfig()

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.type).toBe('NETWORK_ERROR')
    })

    it('passes an optional lmsMacAddress through the masked-config schema', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.100',
          lmsPort: 9000,
          lmsMacAddress: '00:11:22:33:44:55',
          playerId: 'aa:bb:cc:dd:ee:ff',
          hasFanartKey: false,
          isConfigured: true,
          language: 'en',
        }),
      })

      const result = await getConfig()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.lmsMacAddress).toBe('00:11:22:33:44:55')
    })

    it('defaults hasDiscogsToken to false when the backend omits it', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.100',
          lmsPort: 9000,
          playerId: 'aa:bb:cc:dd:ee:ff',
          hasFanartKey: false,
          isConfigured: true,
          language: 'en',
        }),
      })

      const result = await getConfig()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.hasDiscogsToken).toBe(false)
    })

    it('passes hasDiscogsToken through the masked-config schema', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.100',
          lmsPort: 9000,
          playerId: 'aa:bb:cc:dd:ee:ff',
          hasFanartKey: false,
          hasDiscogsToken: true,
          isConfigured: true,
          language: 'en',
        }),
      })

      const result = await getConfig()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.hasDiscogsToken).toBe(true)
    })

    it('defaults hasListenBrainzToken to false and leaves the username undefined when the backend omits them', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.100',
          lmsPort: 9000,
          playerId: 'aa:bb:cc:dd:ee:ff',
          hasFanartKey: false,
          hasDiscogsToken: true,
          isConfigured: true,
          language: 'en',
        }),
      })

      const result = await getConfig()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.hasListenBrainzToken).toBe(false)
      expect(result.value.listenBrainzUsername).toBeUndefined()
    })

    it('passes listenBrainzUsername and hasListenBrainzToken through the masked-config schema', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.100',
          lmsPort: 9000,
          playerId: 'aa:bb:cc:dd:ee:ff',
          hasFanartKey: false,
          hasDiscogsToken: false,
          listenBrainzUsername: 'lb-listener',
          hasListenBrainzToken: true,
          isConfigured: true,
          language: 'en',
        }),
      })

      const result = await getConfig()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.listenBrainzUsername).toBe('lb-listener')
      expect(result.value.hasListenBrainzToken).toBe(true)
    })

    it('rejects a non-string listenBrainzUsername as a parse error', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.100',
          lmsPort: 9000,
          playerId: 'aa:bb:cc:dd:ee:ff',
          hasFanartKey: false,
          listenBrainzUsername: 42,
          isConfigured: true,
          language: 'en',
        }),
      })

      const result = await getConfig()

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.type).toBe('PARSE_ERROR')
    })
  })

  describe('updateConfig', () => {
    it('sends PUT with updates and returns updated config', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          lmsHost: '192.168.1.200',
          lmsPort: 9000,
          playerId: 'ff:ee:dd:cc:bb:aa',
          hasFanartKey: false,
          isConfigured: true,
          language: 'de',
        }),
      })

      const result = await updateConfig({
        lmsHost: '192.168.1.200',
        playerId: 'ff:ee:dd:cc:bb:aa',
        language: 'de',
      })

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.lmsHost).toBe('192.168.1.200')
      expect(result.value.playerId).toBe('ff:ee:dd:cc:bb:aa')
      expect(result.value.language).toBe('de')

      const fetchCall = fetchMock.mock.calls[0]
      expect(fetchCall?.[1]?.method).toBe('PUT')
    })
  })

  describe('onConfigUpdated', () => {
    const savedConfig = {
      lmsHost: '192.168.1.200',
      lmsPort: 9000,
      playerId: 'ff:ee:dd:cc:bb:aa',
      hasFanartKey: false,
      hasListenBrainzToken: true,
      isConfigured: true,
      language: 'en',
    }

    it('notifies listeners with the saved config after a successful update', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => savedConfig })
      const listener = vi.fn<(config: { readonly hasListenBrainzToken: boolean }) => void>()
      const unsubscribe = onConfigUpdated(listener)

      await updateConfig({ listenBrainzToken: 'tok' })

      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener.mock.calls[0]?.[0].hasListenBrainzToken).toBe(true)
      unsubscribe()
    })

    it('does not notify listeners when the update fails', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
      const listener = vi.fn()
      const unsubscribe = onConfigUpdated(listener)

      await updateConfig({ listenBrainzToken: 'tok' })

      expect(listener).not.toHaveBeenCalled()
      unsubscribe()
    })

    it('does not notify on a plain getConfig read', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => savedConfig })
      const listener = vi.fn()
      const unsubscribe = onConfigUpdated(listener)

      await getConfig()

      expect(listener).not.toHaveBeenCalled()
      unsubscribe()
    })

    it('stops notifying after unsubscribe', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => savedConfig })
      const listener = vi.fn()
      onConfigUpdated(listener)()

      await updateConfig({ listenBrainzToken: 'tok' })

      expect(listener).not.toHaveBeenCalled()
    })
  })
})
