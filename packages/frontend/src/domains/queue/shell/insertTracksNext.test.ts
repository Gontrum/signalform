import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@signalform/shared'
import { insertNext } from '@/platform/api/queueApi'
import { insertTracksNext } from './insertTracksNext'

vi.mock('@/platform/api/queueApi', () => ({ insertNext: vi.fn() }))

const urlsUpTo = (count: number): readonly string[] =>
  Array.from({ length: count }, (_, index) => `tidal://${String(index + 1)}.flc`)

describe('insertTracksNext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(insertNext).mockResolvedValue(ok(undefined))
  })

  it('drops empty urls before it cuts off after 500 tracks', async () => {
    await insertTracksNext(['', ...urlsUpTo(501), ''])

    expect(vi.mocked(insertNext).mock.calls).toEqual([[urlsUpTo(500)]])
  })

  it('returns the error of the request', async () => {
    const failure = err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' } as const)
    vi.mocked(insertNext).mockResolvedValue(failure)

    expect(await insertTracksNext(['a'])).toEqual(failure)
  })
})
