import type { ListenBrainzAvailability } from '@/domains/user/core/service'
import type { DiscoveryKind } from './import-form'

export const USER_DISCOVERY_KINDS: readonly DiscoveryKind[] = ['top-tracks', 'loved', 'recommended']

export type DiscoveryImportHintKey =
  'settings.profileNoListenBrainz' | 'playlists.import.errorDiscoveryNotConfigured'

export const isDiscoveryKindAvailable = (
  kind: DiscoveryKind,
  availability: ListenBrainzAvailability,
): boolean => availability.hasUsername || !USER_DISCOVERY_KINDS.includes(kind)

export const discoveryImportHintKey = (
  availability: ListenBrainzAvailability,
  profileCount: number,
): DiscoveryImportHintKey | undefined => {
  if (availability.hasUsername) {
    return undefined
  }

  return profileCount > 1
    ? 'settings.profileNoListenBrainz'
    : 'playlists.import.errorDiscoveryNotConfigured'
}
