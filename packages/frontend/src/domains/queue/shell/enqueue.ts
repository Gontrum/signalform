import { err, type Result } from '@signalform/shared'
import { toInsertableUrls } from '@/domains/queue/core/service'
import type { QueueMutationError, QueuePlacement } from '@/domains/queue/core/types'
import {
  addAlbumToQueue,
  addTidalSearchAlbumToQueue,
  addToQueue,
  addTrackListToQueue,
  insertAlbumNext,
  insertNext,
} from '@/platform/api/queueApi'

type EnqueueResult = Promise<Result<void, QueueMutationError>>

type TidalSearchAlbum = {
  readonly title: string
  readonly artist: string
  readonly trackUrls: readonly string[]
}

const insertTracksNext = async (urls: readonly string[]): EnqueueResult => {
  const insertableUrls = toInsertableUrls(urls)
  return insertableUrls.length === 0
    ? err({ type: 'VALIDATION_ERROR', status: 400, message: 'No playable tracks to insert' })
    : await insertNext(insertableUrls)
}

export const enqueueTrack = async (url: string, placement: QueuePlacement): EnqueueResult =>
  await (placement === 'next' ? insertNext([url]) : addToQueue(url))

export const enqueueAlbum = async (albumId: string, placement: QueuePlacement): EnqueueResult =>
  await (placement === 'next' ? insertAlbumNext(albumId) : addAlbumToQueue(albumId))

export const enqueueTracks = async (
  urls: readonly string[],
  placement: QueuePlacement,
): EnqueueResult =>
  await (placement === 'next' ? insertTracksNext(urls) : addTrackListToQueue(urls))

export const enqueueTidalSearchAlbum = async (
  { title, artist, trackUrls }: TidalSearchAlbum,
  placement: QueuePlacement,
): EnqueueResult =>
  await (placement === 'next'
    ? insertTracksNext(trackUrls)
    : addTidalSearchAlbumToQueue(title, artist, trackUrls))
