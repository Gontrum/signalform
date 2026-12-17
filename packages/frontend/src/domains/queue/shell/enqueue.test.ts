import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@signalform/shared'
import * as queueApi from '@/platform/api/queueApi'
import { enqueueAlbum, enqueueTidalSearchAlbum, enqueueTrack, enqueueTracks } from './enqueue'

vi.mock('@/platform/api/queueApi', () => ({
  addAlbumToQueue: vi.fn(),
  addTidalSearchAlbumToQueue: vi.fn(),
  addToQueue: vi.fn(),
  addTrackListToQueue: vi.fn(),
  insertAlbumNext: vi.fn(),
  insertNext: vi.fn(),
}))

const api = vi.mocked(queueApi)

const endpoints = [
  'addAlbumToQueue',
  'addTidalSearchAlbumToQueue',
  'addToQueue',
  'addTrackListToQueue',
  'insertAlbumNext',
  'insertNext',
] as const

type Case = {
  readonly name: string
  readonly run: () => ReturnType<typeof enqueueTrack>
  readonly endpoint: (typeof endpoints)[number]
  readonly args: readonly unknown[]
}

const sentRequests = (): readonly (readonly unknown[])[] =>
  endpoints.flatMap((name) => api[name].mock.calls.map((args) => [name, ...args]))

const tidalAlbum = { title: 'Blue Train', artist: 'John Coltrane', trackUrls: ['b', '', 'a'] }

const cases: readonly Case[] = [
  {
    name: 'enqueueTrack next',
    run: () => enqueueTrack('a', 'next'),
    endpoint: 'insertNext',
    args: [['a']],
  },
  {
    name: 'enqueueTrack end',
    run: () => enqueueTrack('a', 'end'),
    endpoint: 'addToQueue',
    args: ['a'],
  },
  {
    name: 'enqueueAlbum next',
    run: () => enqueueAlbum('42', 'next'),
    endpoint: 'insertAlbumNext',
    args: ['42'],
  },
  {
    name: 'enqueueAlbum end',
    run: () => enqueueAlbum('42', 'end'),
    endpoint: 'addAlbumToQueue',
    args: ['42'],
  },
  {
    name: 'enqueueTracks next',
    run: () => enqueueTracks(['b', '', 'a'], 'next'),
    endpoint: 'insertNext',
    args: [['b', 'a']],
  },
  {
    name: 'enqueueTracks end',
    run: () => enqueueTracks(['b', '', 'a'], 'end'),
    endpoint: 'addTrackListToQueue',
    args: [['b', '', 'a']],
  },
  {
    name: 'enqueueTidalSearchAlbum next',
    run: () => enqueueTidalSearchAlbum(tidalAlbum, 'next'),
    endpoint: 'insertNext',
    args: [['b', 'a']],
  },
  {
    name: 'enqueueTidalSearchAlbum end',
    run: () => enqueueTidalSearchAlbum(tidalAlbum, 'end'),
    endpoint: 'addTidalSearchAlbumToQueue',
    args: ['Blue Train', 'John Coltrane', ['b', '', 'a']],
  },
]

const nothingToInsert: readonly Pick<Case, 'name' | 'run'>[] = [
  { name: 'enqueueTracks', run: () => enqueueTracks(['', ''], 'next') },
  {
    name: 'enqueueTidalSearchAlbum',
    run: () => enqueueTidalSearchAlbum({ ...tidalAlbum, trackUrls: [] }, 'next'),
  },
]

describe('enqueue', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    endpoints.forEach((name) => api[name].mockResolvedValue(ok(undefined)))
  })

  it.each(cases)('$name sends one request to $endpoint', async ({ run, endpoint, args }) => {
    expect(await run()).toEqual(ok(undefined))
    expect(sentRequests()).toEqual([[endpoint, ...args]])
  })

  it.each(cases)('$name passes the request error through', async ({ run, endpoint }) => {
    const failure = err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' } as const)
    api[endpoint].mockResolvedValue(failure)

    expect(await run()).toEqual(failure)
  })

  it.each(nothingToInsert)(
    '$name fails without a request when no track can be inserted',
    async ({ run }) => {
      expect(await run()).toEqual(
        err({ type: 'VALIDATION_ERROR', status: 400, message: 'No playable tracks to insert' }),
      )
      expect(sentRequests()).toEqual([])
    },
  )
})
