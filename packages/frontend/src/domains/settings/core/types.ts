export type ConfigUpdate = {
  readonly lmsHost?: string
  readonly lmsPort?: number
  readonly lmsMacAddress?: string | null
  readonly playerId?: string
  readonly fanartApiKey?: string
  readonly discogsToken?: string
  readonly listenBrainzUsername?: string
  readonly listenBrainzToken?: string
  readonly language?: 'en' | 'de'
  readonly personalRadioEnabled?: boolean
  readonly scrobblingEnabled?: boolean
  readonly personalRadioDiscovery?: number
}
