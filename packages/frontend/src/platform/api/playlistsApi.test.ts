import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  savePlaylist,
  listPlaylists,
  loadPlaylist,
  deletePlaylist,
  renamePlaylist,
  getPlaylistTracks,
  removePlaylistTrack,
} from './playlistsApi'
import { SELECTED_USER_KEY, USER_HEADER_NAME } from './userHeader'

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>>()

const bodyOf = (init: RequestInit | undefined): unknown => JSON.parse(String(init?.body ?? 'null'))

describe('playlistsApi', () => {
  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe('savePlaylist', () => {
    it("POSTs { name } and reports 'ok'", async () => {
      fetchMock.mockResolvedValue({ ok: true })

      const result = await savePlaylist('Road trip')

      expect(result).toBe('ok')
      const call = fetchMock.mock.calls[0]
      expect(call?.[0]).toContain('/api/playlists')
      expect(call?.[1]?.method).toBe('POST')
      expect(bodyOf(call?.[1])).toEqual({ name: 'Road trip' })
    })

    it("reports 'failed' on http error", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 })

      expect(await savePlaylist('')).toBe('failed')
    })
  })

  describe('listPlaylists', () => {
    it('GETs and returns the parsed playlists', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          playlists: [
            { id: 'a', name: 'One' },
            { id: 'b', name: 'Two' },
          ],
        }),
      })

      const result = await listPlaylists()

      expect(result).toEqual([
        { id: 'a', name: 'One' },
        { id: 'b', name: 'Two' },
      ])
      const call = fetchMock.mock.calls[0]
      expect(call?.[0]).toContain('/api/playlists')
      expect(call?.[1]?.method).toBe('GET')
    })

    it('returns [] when the server has no playlists', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({ playlists: [] }) })

      expect(await listPlaylists()).toEqual([])
    })

    it('returns undefined on http error', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 503 })

      expect(await listPlaylists()).toBeUndefined()
    })

    it('returns undefined when the response shape does not match the schema', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ wrong: 'shape' }),
      })

      expect(await listPlaylists()).toBeUndefined()
    })

    it('rejects when the body is not JSON', async () => {
      fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 200 }))

      await expect(listPlaylists()).rejects.toThrow(SyntaxError)
    })
  })

  describe('loadPlaylist', () => {
    it('POSTs { id } and returns true on ok', async () => {
      fetchMock.mockResolvedValue({ ok: true })

      const result = await loadPlaylist('pl-1')

      expect(result).toBe(true)
      const call = fetchMock.mock.calls[0]
      expect(call?.[0]).toContain('/api/playlists/load')
      expect(call?.[1]?.method).toBe('POST')
      expect(bodyOf(call?.[1])).toEqual({ id: 'pl-1' })
    })

    it('returns false on http error', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 404 })

      expect(await loadPlaylist('missing')).toBe(false)
    })
  })

  describe('renamePlaylist', () => {
    it("PATCHes /api/playlists/:id with { name } and reports 'ok'", async () => {
      fetchMock.mockResolvedValue({ ok: true })

      const result = await renamePlaylist('pl-1', 'Road trip vol. 2')

      expect(result).toBe('ok')
      const call = fetchMock.mock.calls[0]
      expect(String(call?.[0])).toMatch(/\/api\/playlists\/pl-1$/u)
      expect(call?.[1]?.method).toBe('PATCH')
      expect(bodyOf(call?.[1])).toEqual({ name: 'Road trip vol. 2' })
    })

    it('encodes ids containing special characters', async () => {
      fetchMock.mockResolvedValue({ ok: true })

      await renamePlaylist('my mix/2?a=b', 'New')

      const call = fetchMock.mock.calls[0]
      expect(String(call?.[0])).toMatch(/\/api\/playlists\/my%20mix%2F2%3Fa%3Db$/u)
    })

    it("reports 'failed' when the server rejects the name", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 })

      expect(await renamePlaylist('pl-1', '   ')).toBe('failed')
    })

    it("reports 'failed' when LMS is unreachable", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 503 })

      expect(await renamePlaylist('pl-1', 'New')).toBe('failed')
    })
  })

  describe('deletePlaylist', () => {
    it("DELETEs /api/playlists/:id without a body and reports 'ok'", async () => {
      fetchMock.mockResolvedValue({ ok: true })

      const result = await deletePlaylist('pl-1')

      expect(result).toBe('ok')
      const call = fetchMock.mock.calls[0]
      // Anchored: `toContain` would also pass for `/api/playlists/pl-1/x`.
      expect(String(call?.[0])).toMatch(/\/api\/playlists\/pl-1$/u)
      const init = call?.[1]
      expect(init).toBeDefined()
      expect(init?.method).toBe('DELETE')
      expect(init?.body).toBeUndefined()
    })

    it('encodes ids containing special characters', async () => {
      fetchMock.mockResolvedValue({ ok: true })

      await deletePlaylist('my mix/2?a=b')

      const call = fetchMock.mock.calls[0]
      expect(String(call?.[0])).toMatch(/\/api\/playlists\/my%20mix%2F2%3Fa%3Db$/u)
    })

    it("reports 'failed' on http error", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 })

      expect(await deletePlaylist('missing')).toBe('failed')
    })
  })

  describe('getPlaylistTracks', () => {
    // Not alphabetical, and the indices start at 5: a page from offset 5
    // carries the positions in the whole playlist, not in the page.
    const serverPage = {
      tracks: [
        { index: 5, title: 'Zoo Station', artist: 'U2', album: 'Achtung Baby', duration: 276 },
        { index: 6, title: 'Anthem', artist: 'Leonard Cohen', album: 'The Future' },
        { index: 7, title: 'Bad', artist: 'U2', album: 'The Unforgettable Fire', duration: 366 },
      ],
      hasMore: false,
    }

    it('GETs /api/playlists/:id/tracks with limit and offset', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => serverPage })

      await getPlaylistTracks('pl-1', 50, 100)

      const call = fetchMock.mock.calls[0]
      expect(String(call?.[0])).toMatch(/\/api\/playlists\/pl-1\/tracks\?/u)
      expect(String(call?.[0])).toContain('limit=50')
      expect(String(call?.[0])).toContain('offset=100')
      expect(call?.[1]?.method).toBe('GET')
    })

    it('defaults to the first page when limit and offset are omitted', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => serverPage })

      await getPlaylistTracks('pl-1')

      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('limit=250&offset=0')
    })

    it('encodes ids containing special characters', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => serverPage })

      await getPlaylistTracks('my mix/2?a=b')

      expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
        '/api/playlists/my%20mix%2F2%3Fa%3Db/tracks?',
      )
    })

    it('returns the tracks in server order with their real playlist indices', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => serverPage })

      const result = await getPlaylistTracks('pl-1')

      expect(result?.tracks.map((track) => track.index)).toEqual([5, 6, 7])
      expect(result?.tracks.map((track) => track.title)).toEqual(['Zoo Station', 'Anthem', 'Bad'])
      expect(result?.tracks[1]?.duration).toBeUndefined()
      expect(result?.tracks[2]?.duration).toBe(366)
    })

    it('takes hasMore from the response when another page exists', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ ...serverPage, hasMore: true }),
      })

      expect((await getPlaylistTracks('pl-1'))?.hasMore).toBe(true)
    })

    it('rejects a response without hasMore instead of defaulting it to false', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({ tracks: serverPage.tracks }) })

      // A silent `hasMore: false` would look like "the playlist ends here" and
      // hide every track after the first page.
      expect(await getPlaylistTracks('pl-1')).toBeUndefined()
    })

    it('rejects a hasMore that is not a boolean', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ tracks: [], hasMore: 'yes' }),
      })

      expect(await getPlaylistTracks('pl-1')).toBeUndefined()
    })

    it('rejects a track missing its index', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          tracks: [{ title: 'Bad', artist: 'U2', album: 'The Unforgettable Fire' }],
          hasMore: false,
        }),
      })

      expect(await getPlaylistTracks('pl-1')).toBeUndefined()
    })

    it('returns undefined on http error', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 503 })

      expect(await getPlaylistTracks('pl-1')).toBeUndefined()
    })
  })

  describe('removePlaylistTrack', () => {
    it('DELETEs /api/playlists/:id/tracks/:index without a body', async () => {
      fetchMock.mockResolvedValue({ ok: true })

      const result = await removePlaylistTrack('pl-1', 7)

      expect(result).toBe('ok')
      const call = fetchMock.mock.calls[0]
      expect(String(call?.[0])).toMatch(/\/api\/playlists\/pl-1\/tracks\/7$/u)
      expect(call?.[1]?.method).toBe('DELETE')
      expect(call?.[1]?.body).toBeUndefined()
    })

    it('puts index 0 into the url', async () => {
      fetchMock.mockResolvedValue({ ok: true })

      await removePlaylistTrack('pl-1', 0)

      // A truthiness check on the index drops exactly the first track.
      expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(/\/api\/playlists\/pl-1\/tracks\/0$/u)
    })

    it('encodes ids containing special characters', async () => {
      fetchMock.mockResolvedValue({ ok: true })

      await removePlaylistTrack('my mix/2?a=b', 3)

      expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(
        /\/api\/playlists\/my%20mix%2F2%3Fa%3Db\/tracks\/3$/u,
      )
    })

    it("reports 'failed' when the server rejects the index", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 })

      expect(await removePlaylistTrack('pl-1', 99)).toBe('failed')
    })

    it("reports 'failed' when LMS is unreachable", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 503 })

      expect(await removePlaylistTrack('pl-1', 1)).toBe('failed')
    })
  })

  // The 409 body is the only thing telling "LMS is gone" apart from "LMS
  // cannot write playlists at all" — every write has to read it.
  describe("the server's missing playlist folder", () => {
    const givenNoPlaylistDir = (): void => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({
          error: 'PLAYLIST_DIR_NOT_CONFIGURED',
          message: 'Lyrion Music Server has no playlist folder configured',
        }),
      })
    }

    it("savePlaylist reports 'no-playlist-dir'", async () => {
      givenNoPlaylistDir()

      expect(await savePlaylist('Road trip')).toBe('no-playlist-dir')
    })

    it("renamePlaylist reports 'no-playlist-dir'", async () => {
      givenNoPlaylistDir()

      expect(await renamePlaylist('pl-1', 'New')).toBe('no-playlist-dir')
    })

    it("deletePlaylist reports 'no-playlist-dir'", async () => {
      givenNoPlaylistDir()

      expect(await deletePlaylist('pl-1')).toBe('no-playlist-dir')
    })

    it("removePlaylistTrack reports 'no-playlist-dir'", async () => {
      givenNoPlaylistDir()

      expect(await removePlaylistTrack('pl-1', 3)).toBe('no-playlist-dir')
    })

    it("reports 'failed' for a 503 whose body carries the server's own error code", async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ error: 'LMS_UNREACHABLE', message: 'Cannot connect' }),
      })

      expect(await savePlaylist('Road trip')).toBe('failed')
    })

    it("reports 'failed' when the error body is not JSON", async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.reject(new SyntaxError('Unexpected end of JSON input')),
      })

      expect(await savePlaylist('Road trip')).toBe('failed')
    })

    it("reports 'failed' when the error response carries no body at all", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500 })

      expect(await savePlaylist('Road trip')).toBe('failed')
    })

    it('does not read a body from a successful write', async () => {
      const json = vi.fn()
      fetchMock.mockResolvedValue({ ok: true, json })

      expect(await savePlaylist('Road trip')).toBe('ok')
      expect(json).not.toHaveBeenCalled()
    })
  })

  describe('a playlist that is gone from the server', () => {
    const givenPlaylistNotFound = (): void => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({
          error: 'PLAYLIST_NOT_FOUND',
          message:
            'That playlist no longer exists on Lyrion Music Server. Your list of playlists may be out of date — reload it and try again.',
        }),
      })
    }

    it("renamePlaylist reports 'playlist-gone'", async () => {
      givenPlaylistNotFound()

      expect(await renamePlaylist('pl-1', 'New')).toBe('playlist-gone')
    })

    it("deletePlaylist reports 'playlist-gone'", async () => {
      givenPlaylistNotFound()

      expect(await deletePlaylist('pl-1')).toBe('playlist-gone')
    })

    it("removePlaylistTrack reports 'playlist-gone'", async () => {
      givenPlaylistNotFound()

      expect(await removePlaylistTrack('pl-1', 3)).toBe('playlist-gone')
    })

    it("reports 'failed' for a 404 without the code", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) })

      expect(await deletePlaylist('pl-1')).toBe('failed')
    })
  })

  describe('selected-user header', () => {
    it('sends the selected profile id when saving and loading playlists', async () => {
      localStorage.setItem(SELECTED_USER_KEY, 'u2')
      fetchMock.mockResolvedValue({ ok: true })

      await savePlaylist('Road trip')
      await loadPlaylist('p1')

      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get(USER_HEADER_NAME)).toBe('u2')
      expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get(USER_HEADER_NAME)).toBe('u2')
    })
  })
})
