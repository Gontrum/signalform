import type { Language } from '@/types/i18n'

const DEFAULT_LMS_PORT = 9000

export const setupSteps = ['server', 'player', 'keys', 'done'] as const

export type SetupStep = (typeof setupSteps)[number]

type ResolvedSetupServer = {
  readonly host: string
  readonly port: number
}

type SetupConfigUpdate = {
  readonly lmsHost: string
  readonly lmsPort: number
  readonly playerId: string
  readonly language: Language
  readonly fanartApiKey?: string
  readonly discogsToken?: string
}

const parsePort = (value: string): number => {
  const parsedPort = Number.parseInt(value, 10)

  return Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : DEFAULT_LMS_PORT
}

export const resolveSetupServer = (input: {
  readonly selectedHost: string
  readonly selectedPort: number
  readonly manualHost: string
  readonly manualPort: string
}): ResolvedSetupServer | null => {
  const host = input.selectedHost || input.manualHost.trim()

  if (!host) {
    return null
  }

  return {
    host,
    port: input.selectedPort || parsePort(input.manualPort),
  }
}

export const createSetupConfigUpdate = (input: {
  readonly host: string
  readonly port: number
  readonly playerId: string
  readonly language: Language
  readonly fanartApiKey: string
  readonly discogsToken?: string
}): SetupConfigUpdate => {
  return {
    lmsHost: input.host,
    lmsPort: input.port,
    playerId: input.playerId,
    language: input.language,
    ...(input.fanartApiKey ? { fanartApiKey: input.fanartApiKey } : {}),
    ...(input.discogsToken ? { discogsToken: input.discogsToken } : {}),
  }
}
