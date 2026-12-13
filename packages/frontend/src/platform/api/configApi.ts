import { z } from 'zod'
import type { Result } from '@signalform/shared'
import { getApiUrl } from '@/utils/runtimeUrls'
import { fetchJsonResult } from '@/platform/api/requestResult'

const MaskedConfigSchema = z.object({
  lmsHost: z.string(),
  lmsPort: z.number(),
  lmsMacAddress: z.string().optional(),
  playerId: z.string(),
  hasFanartKey: z.boolean(),
  // Tolerate a backend that predates this field (rollback + cached frontend
  // bundle): a missing flag degrades to `false` instead of failing the parse.
  hasDiscogsToken: z.boolean().optional().default(false),
  listenBrainzUsername: z.string().optional(),
  hasListenBrainzToken: z.boolean().optional().default(false),
  isConfigured: z.boolean(),
  configuredAt: z.string().optional(),
  language: z.enum(['en', 'de']),
  personalRadioEnabled: z.boolean().optional(),
  scrobblingEnabled: z.boolean().optional(),
  personalRadioDiscovery: z.number().optional(),
})

export type MaskedConfig = z.infer<typeof MaskedConfigSchema>

export type ConfigApiError =
  | { readonly type: 'NETWORK_ERROR'; readonly message: string }
  | { readonly type: 'SERVER_ERROR'; readonly status: number; readonly message: string }
  | { readonly type: 'PARSE_ERROR'; readonly message: string }

import type { ConfigUpdate } from '@/domains/settings/core/types'
export type { ConfigUpdate }

const mapConfigParseError = (message: string): ConfigApiError => ({
  type: 'PARSE_ERROR',
  message,
})

const mapConfigThrownError = (error: unknown): ConfigApiError => ({
  type: 'NETWORK_ERROR',
  message: error instanceof Error ? error.message : 'Network error',
})

const mapConfigHttpError = (response: Response): ConfigApiError => ({
  type: 'SERVER_ERROR',
  status: response.status,
  message: `HTTP ${response.status}`,
})

export const getConfig = async (): Promise<Result<MaskedConfig, ConfigApiError>> => {
  return await fetchJsonResult(
    getApiUrl('/api/config'),
    {
      signal: AbortSignal.timeout(5000),
    },
    {
      schema: MaskedConfigSchema,
      mapHttpError: mapConfigHttpError,
      mapThrownError: mapConfigThrownError,
      mapParseError: mapConfigParseError,
    },
  )
}

type ConfigUpdatedListener = (config: MaskedConfig) => void

const configUpdatedListeners = { current: [] as readonly ConfigUpdatedListener[] }

export const onConfigUpdated = (listener: ConfigUpdatedListener): (() => void) => {
  configUpdatedListeners.current = [...configUpdatedListeners.current, listener]
  return () => {
    configUpdatedListeners.current = configUpdatedListeners.current.filter(
      (registered) => registered !== listener,
    )
  }
}

export const updateConfig = async (
  updates: ConfigUpdate,
): Promise<Result<MaskedConfig, ConfigApiError>> => {
  const result = await fetchJsonResult(
    getApiUrl('/api/config'),
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
      signal: AbortSignal.timeout(5000),
    },
    {
      schema: MaskedConfigSchema,
      mapHttpError: mapConfigHttpError,
      mapThrownError: mapConfigThrownError,
      mapParseError: mapConfigParseError,
    },
  )
  if (result.ok) {
    configUpdatedListeners.current.forEach((listener) => {
      listener(result.value)
    })
  }
  return result
}
