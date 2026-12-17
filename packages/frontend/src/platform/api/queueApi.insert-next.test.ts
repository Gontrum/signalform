import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { insertAlbumNext, insertNext } from './queueApi'

const fetchMock = vi.fn()

const jsonError = (status: number, message: string): Response =>
  new Response(JSON.stringify({ message }), { status })

const cases = [
  {
    name: 'insertNext',
    send: async (): ReturnType<typeof insertNext> =>
      await insertNext(['file:///b.flac', 'file:///a.flac']),
    url: '/api/queue/insert-next',
    body: { trackUrls: ['file:///b.flac', 'file:///a.flac'] },
    timeoutMs: 15000,
    request: 'Insert tracks next request',
    fallback: 'Failed to insert tracks next: HTTP 503',
  },
  {
    name: 'insertAlbumNext',
    send: async (): ReturnType<typeof insertNext> => await insertAlbumNext('42'),
    url: '/api/queue/insert-album-next',
    body: { albumId: '42' },
    timeoutMs: 5000,
    request: 'Insert album next request',
    fallback: 'Failed to insert album next: HTTP 503',
  },
] as const

describe.each(cases)('$name', ({ send, url, body, timeoutMs, request, fallback }) => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('posts the body with its timeout and returns ok on 204', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    const result = await send()

    expect(result).toEqual({ ok: true, value: undefined })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [calledUrl, options] = fetchMock.mock.calls[0] ?? []
    expect(new URL(String(calledUrl), 'http://localhost').pathname).toBe(url)
    expect(options).toMatchObject({ method: 'POST', body: JSON.stringify(body) })
    expect(timeout.mock.calls).toEqual([[timeoutMs]])
  })

  it('returns VALIDATION_ERROR on 400', async () => {
    fetchMock.mockResolvedValue(jsonError(400, 'Invalid body'))

    expect(await send()).toEqual({
      ok: false,
      error: { type: 'VALIDATION_ERROR', status: 400, message: 'Invalid body' },
    })
  })

  it('returns SERVER_ERROR with the message of the backend on 503', async () => {
    fetchMock.mockResolvedValue(jsonError(503, 'LMS unreachable'))

    expect(await send()).toEqual({
      ok: false,
      error: { type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' },
    })
  })

  it('falls back to its own message when the 503 has no body', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 503 }))

    expect(await send()).toEqual({
      ok: false,
      error: { type: 'SERVER_ERROR', status: 503, message: fallback },
    })
  })

  it('returns TIMEOUT_ERROR when the request times out', async () => {
    fetchMock.mockRejectedValue(new DOMException('signal timed out', 'TimeoutError'))

    const result = await send()

    expect(result).toMatchObject({ ok: false, error: { type: 'TIMEOUT_ERROR' } })
    expect(result.ok ? '' : result.error.message).toBe(`${request} timed out`)
  })

  it('returns NETWORK_ERROR when fetch throws', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    expect(await send()).toMatchObject({ ok: false, error: { type: 'NETWORK_ERROR' } })
  })
})
