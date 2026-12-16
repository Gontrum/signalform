import { z } from 'zod'
import { getApiUrl } from '@/utils/runtimeUrls'
import { withUserHeader } from '@/platform/api/userHeader'
import {
  isListenBrainzNotConfigured,
  LISTENBRAINZ_NOT_CONFIGURED,
  type ListenBrainzNotConfigured,
} from '@/platform/api/listenBrainzNotConfigured'

const PersonalRadioResultSchema = z.object({
  tracksAdded: z.number(),
  seedArtists: z.array(z.string()),
})

export const startPersonalRadio = async (): Promise<
  | {
      readonly tracksAdded: number
      readonly seedArtists: readonly string[]
    }
  | ListenBrainzNotConfigured
  | null
> => {
  try {
    const response = await fetch(
      getApiUrl('/api/personal-radio/start'),
      withUserHeader({
        method: 'POST',
        signal: AbortSignal.timeout(30000),
      }),
    )
    if (!response.ok) {
      return (await isListenBrainzNotConfigured(response)) ? LISTENBRAINZ_NOT_CONFIGURED : null
    }
    const raw: unknown = await response.json()
    const parsed = PersonalRadioResultSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
