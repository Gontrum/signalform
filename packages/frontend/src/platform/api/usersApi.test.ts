import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { getUsers, createUser, renameUser, deleteUser, setUserListenBrainz } from './usersApi'
import { SELECTED_USER_KEY, USER_HEADER_NAME } from './userHeader'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>>()

describe('usersApi', () => {
  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe('getUsers', () => {
    it('returns users and activeListenerId on success', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          users: [
            { id: 'u1', name: 'Ada', listenBrainzUsername: 'ada_lb', hasListenBrainzToken: true },
            { id: 'u2', name: 'Ben', hasListenBrainzToken: false },
          ],
          activeListenerId: 'u1',
        }),
      })

      const result = await getUsers()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.users).toHaveLength(2)
      expect(result.value.users[0]).toEqual({
        id: 'u1',
        name: 'Ada',
        listenBrainzUsername: 'ada_lb',
        hasListenBrainzToken: true,
      })
      expect(result.value.users[1]?.listenBrainzUsername).toBeUndefined()
      expect(result.value.users[1]?.hasListenBrainzToken).toBe(false)
      expect(result.value.activeListenerId).toBe('u1')
    })

    it('accepts a response without activeListenerId', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ users: [] }),
      })

      const result = await getUsers()

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.users).toEqual([])
      expect(result.value.activeListenerId).toBeUndefined()
    })

    it('returns SERVER_ERROR on non-200', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({}),
      })

      const result = await getUsers()

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.type).toBe('SERVER_ERROR')
      if (result.error.type !== 'SERVER_ERROR') return
      expect(result.error.status).toBe(500)
    })

    it('returns NETWORK_ERROR on fetch failure', async () => {
      fetchMock.mockRejectedValue(new Error('Connection refused'))

      const result = await getUsers()

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.type).toBe('NETWORK_ERROR')
    })

    it('returns PARSE_ERROR on malformed body', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ users: [{ id: 'u1' }] }),
      })

      const result = await getUsers()

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.type).toBe('PARSE_ERROR')
    })

    it('injects the selected-user header into the request', async () => {
      localStorage.setItem(SELECTED_USER_KEY, 'u1')
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ users: [] }),
      })

      await getUsers()

      const init = fetchMock.mock.calls[0]?.[1]
      expect(new Headers(init?.headers).get(USER_HEADER_NAME)).toBe('u1')
    })
  })

  describe('createUser', () => {
    it('sends POST with the name and returns the created user', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({ id: 'u3', name: 'Cleo' }),
      })

      const result = await createUser('Cleo')

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value).toEqual({ id: 'u3', name: 'Cleo' })

      const fetchCall = fetchMock.mock.calls[0]
      expect(fetchCall?.[0]).toContain('/api/users')
      expect(fetchCall?.[1]?.method).toBe('POST')
      expect(fetchCall?.[1]?.body).toBe(JSON.stringify({ name: 'Cleo' }))
    })

    it('returns SERVER_ERROR with the status on 400', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })

      const result = await createUser('')

      expect(result).toEqual({
        ok: false,
        error: { type: 'SERVER_ERROR', status: 400, message: 'HTTP 400' },
      })
    })

    it('returns NETWORK_ERROR when the request throws', async () => {
      fetchMock.mockRejectedValue(new Error('offline'))

      const result = await createUser('Cleo')

      expect(result).toEqual({ ok: false, error: { type: 'NETWORK_ERROR', message: 'offline' } })
    })
  })

  describe('renameUser', () => {
    it('sends PUT to /api/users/:id with the new name', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200 })

      const result = await renameUser('u2', 'Benjamin')

      expect(result.ok).toBe(true)

      const fetchCall = fetchMock.mock.calls[0]
      expect(fetchCall?.[0]).toContain('/api/users/u2')
      expect(fetchCall?.[1]?.method).toBe('PUT')
      expect(fetchCall?.[1]?.body).toBe(JSON.stringify({ name: 'Benjamin' }))
    })

    it('returns SERVER_ERROR with the status on 404', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 404 })

      const result = await renameUser('missing', 'Benjamin')

      expect(result).toEqual({
        ok: false,
        error: { type: 'SERVER_ERROR', status: 404, message: 'HTTP 404' },
      })
    })
  })

  describe('deleteUser', () => {
    it('sends DELETE to /api/users/:id', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 204 })

      const result = await deleteUser('u2')

      expect(result.ok).toBe(true)

      const fetchCall = fetchMock.mock.calls[0]
      expect(fetchCall?.[0]).toContain('/api/users/u2')
      expect(fetchCall?.[1]?.method).toBe('DELETE')
    })

    it('returns SERVER_ERROR on failure', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 404 })

      const result = await deleteUser('missing')

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.type).toBe('SERVER_ERROR')
      if (result.error.type !== 'SERVER_ERROR') return
      expect(result.error.status).toBe(404)
    })
  })

  describe('setUserListenBrainz', () => {
    const maskedBen = {
      id: 'u2',
      name: 'Ben',
      listenBrainzUsername: 'ben_lb',
      hasListenBrainzToken: true,
    }

    it('PUTs only the given fields to /api/users/:id/listenbrainz and returns the masked user', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => maskedBen })

      const result = await setUserListenBrainz('u2', { username: 'ben_lb', token: 'tok-123' })

      expect(result).toEqual({ ok: true, value: maskedBen })
      const fetchCall = fetchMock.mock.calls[0]
      expect(String(fetchCall?.[0])).toMatch(/\/api\/users\/u2\/listenbrainz$/)
      expect(fetchCall?.[1]?.method).toBe('PUT')
      expect(new Headers(fetchCall?.[1]?.headers).get('Content-Type')).toBe('application/json')
      expect(JSON.parse(String(fetchCall?.[1]?.body))).toEqual({
        username: 'ben_lb',
        token: 'tok-123',
      })
    })

    it('omits the token key entirely when only the username changes', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => maskedBen })

      await setUserListenBrainz('u2', { username: 'ben_lb' })

      const body: unknown = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
      expect(body).toEqual({ username: 'ben_lb' })
    })

    it('sends a blank token to clear it', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ ...maskedBen, hasListenBrainzToken: false }),
      })

      const result = await setUserListenBrainz('u2', { token: '' })

      expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ token: '' })
      expect(result.ok && result.value.hasListenBrainzToken).toBe(false)
    })

    it('encodes the user id in the path', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => maskedBen })

      await setUserListenBrainz('a/b', { username: 'x' })

      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/users/a%2Fb/listenbrainz')
    })

    it('returns SERVER_ERROR with the status on 400 and 404', async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) })
      fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })

      const bad = await setUserListenBrainz('u2', { username: 'x' })
      const missing = await setUserListenBrainz('gone', { username: 'x' })

      expect(bad).toEqual({
        ok: false,
        error: { type: 'SERVER_ERROR', status: 400, message: 'HTTP 400' },
      })
      expect(missing).toEqual({
        ok: false,
        error: { type: 'SERVER_ERROR', status: 404, message: 'HTTP 404' },
      })
    })

    it('returns PARSE_ERROR when the response is not a masked user', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'u2' }) })

      const result = await setUserListenBrainz('u2', { username: 'x' })

      expect(result.ok).toBe(false)
      expect(!result.ok && result.error.type).toBe('PARSE_ERROR')
    })

    it('returns NETWORK_ERROR when the request throws', async () => {
      fetchMock.mockRejectedValue(new Error('offline'))

      const result = await setUserListenBrainz('u2', { username: 'x' })

      expect(result).toEqual({ ok: false, error: { type: 'NETWORK_ERROR', message: 'offline' } })
    })
  })
})
