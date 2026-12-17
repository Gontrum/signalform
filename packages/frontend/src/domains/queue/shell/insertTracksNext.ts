import type { Result } from '@signalform/shared'
import type { QueueMutationError } from '@/domains/queue/core/types'
import { insertNext } from '@/platform/api/queueApi'

const MAX_INSERTED_TRACKS = 500

export const insertTracksNext = async (
  urls: readonly string[],
): Promise<Result<void, QueueMutationError>> =>
  await insertNext(urls.filter((url) => url !== '').slice(0, MAX_INSERTED_TRACKS))
