import { z } from 'zod'

export const LISTENBRAINZ_NOT_CONFIGURED = 'listenbrainz-not-configured'
export type ListenBrainzNotConfigured = typeof LISTENBRAINZ_NOT_CONFIGURED

const ErrorBodySchema = z.object({ error: z.string() })

// The radio routes also answer 400 for a disabled feature or an unreadable
// config, so only these messages mean the profile lacks a ListenBrainz account.
const NOT_CONFIGURED_MESSAGES: readonly string[] = [
  'No ListenBrainz username configured',
  'No ListenBrainz token configured',
]

export const isListenBrainzNotConfigured = async (
  response: Pick<Response, 'status' | 'json'>,
): Promise<boolean> => {
  if (response.status !== 400) {
    return false
  }
  try {
    const parsed = ErrorBodySchema.safeParse(await response.json())
    return parsed.success && NOT_CONFIGURED_MESSAGES.includes(parsed.data.error)
  } catch {
    return false
  }
}
