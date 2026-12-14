import { describe, it, expect } from 'vitest'
import {
  USER_DISCOVERY_KINDS,
  discoveryImportHintKey,
  isDiscoveryKindAvailable,
} from './discovery-availability'
import type { DiscoveryKind } from './import-form'

const ALL_KINDS: readonly DiscoveryKind[] = ['tag', 'top-tracks', 'artist', 'loved', 'recommended']
const noUsername = { hasUsername: false, hasToken: true }
const withUsername = { hasUsername: true, hasToken: false }

describe('isDiscoveryKindAvailable', () => {
  it('lists the user-bound kinds', () => {
    expect([...USER_DISCOVERY_KINDS].sort()).toEqual(['loved', 'recommended', 'top-tracks'])
  })

  it('offers only tag and artist without a username, even with a token', () => {
    const available = ALL_KINDS.filter((kind) => isDiscoveryKindAvailable(kind, noUsername))

    expect(available).toEqual(['tag', 'artist'])
  })

  it('offers every kind with a username', () => {
    expect(ALL_KINDS.every((kind) => isDiscoveryKindAvailable(kind, withUsername))).toBe(true)
  })
})

describe('discoveryImportHintKey', () => {
  it('has no hint with a username', () => {
    expect(discoveryImportHintKey(withUsername, 3)).toBeUndefined()
  })

  it('points at the profile settings with several profiles', () => {
    expect(discoveryImportHintKey(noUsername, 2)).toBe('settings.profileNoListenBrainz')
  })

  it('points at the global config with one profile', () => {
    expect(discoveryImportHintKey(noUsername, 1)).toBe(
      'playlists.import.errorDiscoveryNotConfigured',
    )
  })

  it('points at the global config without profiles', () => {
    expect(discoveryImportHintKey(noUsername, 0)).toBe(
      'playlists.import.errorDiscoveryNotConfigured',
    )
  })
})
