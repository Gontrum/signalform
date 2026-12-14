import { describe, it, expect } from 'vitest'
import {
  resolveSelectedUser,
  needsSelection,
  listenBrainzAvailability,
  hasOwnListenBrainzAccount,
  scrobbleTarget,
  scrobbleTargetLine,
  scrobblingToggleAvailable,
  showListenBrainzSetupHint,
  toGlobalListenBrainz,
  toListenBrainzUpdate,
  NO_GLOBAL_LISTENBRAINZ,
} from './service'
import type { ProfileDraft, UserSummary } from './service'

describe('resolveSelectedUser', () => {
  it('returns the stored id when it matches a user', () => {
    const users = givenUsers('alice', 'bob')

    const result = resolveSelectedUser(users, 'bob')

    expect(result).toBe('bob')
  })

  it('returns undefined for a stale stored id with two users', () => {
    const users = givenUsers('alice', 'bob')

    const result = resolveSelectedUser(users, 'gone')

    expect(result).toBeUndefined()
  })

  it('auto-selects a single user without stored id', () => {
    const users = givenUsers('alice')

    const result = resolveSelectedUser(users, undefined)

    expect(result).toBe('alice')
  })

  it('auto-selects the single user when the stored id is stale', () => {
    const users = givenUsers('alice')

    const result = resolveSelectedUser(users, 'gone')

    expect(result).toBe('alice')
  })

  it('returns undefined for an empty user list', () => {
    const result = resolveSelectedUser([], undefined)

    expect(result).toBeUndefined()
  })

  it('returns undefined for multiple users without stored id', () => {
    const users = givenUsers('alice', 'bob')

    const result = resolveSelectedUser(users, undefined)

    expect(result).toBeUndefined()
  })
})

describe('needsSelection', () => {
  it('returns false for an empty list without selection', () => {
    expect(needsSelection([], undefined)).toBe(false)
  })

  it('returns false for an empty list with selection', () => {
    expect(needsSelection([], 'alice')).toBe(false)
  })

  it('returns false for a single user without selection', () => {
    expect(needsSelection(givenUsers('alice'), undefined)).toBe(false)
  })

  it('returns false for a single user with selection', () => {
    expect(needsSelection(givenUsers('alice'), 'alice')).toBe(false)
  })

  it('returns true for two users without selection', () => {
    expect(needsSelection(givenUsers('alice', 'bob'), undefined)).toBe(true)
  })

  it('returns false for two users with selection', () => {
    expect(needsSelection(givenUsers('alice', 'bob'), 'bob')).toBe(false)
  })
})

describe('listenBrainzAvailability', () => {
  const globalBoth = { hasUsername: true, hasToken: true }

  it('uses only the selected user fields when the user has an own username', () => {
    const users = [
      user('alice', { listenBrainzUsername: 'alice-lb', hasListenBrainzToken: true }),
      user('bob', { listenBrainzUsername: 'bob-lb' }),
    ]

    const result = listenBrainzAvailability(users, 'bob', globalBoth)

    expect(result).toEqual({ hasUsername: true, hasToken: false })
  })

  it('uses only the selected user fields when the user has an own token', () => {
    const users = [
      user('alice', { listenBrainzUsername: 'alice-lb' }),
      user('bob', { hasListenBrainzToken: true }),
    ]

    const result = listenBrainzAvailability(users, 'bob', globalBoth)

    expect(result).toEqual({ hasUsername: false, hasToken: true })
  })

  it('does not mix in the global token for a single user with only an own username', () => {
    const users = [user('bob', { listenBrainzUsername: 'bob-lb' })]

    const result = listenBrainzAvailability(users, 'bob', { hasUsername: false, hasToken: true })

    expect(result).toEqual({ hasUsername: true, hasToken: false })
  })

  it('treats a blank own username as absent', () => {
    const users = [user('bob', { listenBrainzUsername: '   ' })]

    const result = listenBrainzAvailability(users, 'bob', { hasUsername: true, hasToken: false })

    expect(result).toEqual({ hasUsername: true, hasToken: false })
  })

  it('falls back to global for zero users', () => {
    const result = listenBrainzAvailability([], undefined, { hasUsername: true, hasToken: false })

    expect(result).toEqual({ hasUsername: true, hasToken: false })
  })

  it('falls back to global for a single user without own credentials', () => {
    const users = [user('bob')]

    const result = listenBrainzAvailability(users, 'bob', { hasUsername: false, hasToken: true })

    expect(result).toEqual({ hasUsername: false, hasToken: true })
  })

  it('returns nothing for a selected user without credentials among two users', () => {
    const users = [
      user('alice', { listenBrainzUsername: 'alice-lb', hasListenBrainzToken: true }),
      user('bob'),
    ]

    const result = listenBrainzAvailability(users, 'bob', globalBoth)

    expect(result).toEqual({ hasUsername: false, hasToken: false })
  })

  it('returns nothing for an unknown id among two users', () => {
    const users = [
      user('alice', { listenBrainzUsername: 'alice-lb', hasListenBrainzToken: true }),
      user('bob'),
    ]

    const result = listenBrainzAvailability(users, 'gone', globalBoth)

    expect(result).toEqual({ hasUsername: false, hasToken: false })
  })

  it('returns nothing for an undefined id among two users', () => {
    const users = [
      user('alice', { listenBrainzUsername: 'alice-lb', hasListenBrainzToken: true }),
      user('bob'),
    ]

    const result = listenBrainzAvailability(users, undefined, globalBoth)

    expect(result).toEqual({ hasUsername: false, hasToken: false })
  })
})

describe('hasOwnListenBrainzAccount', () => {
  it('is false for a blank username without token', () => {
    expect(hasOwnListenBrainzAccount(user('alice', { listenBrainzUsername: '   ' }))).toBe(false)
  })

  it('is false without username and token', () => {
    expect(hasOwnListenBrainzAccount(user('alice'))).toBe(false)
  })

  it('is true for a username-only profile', () => {
    expect(hasOwnListenBrainzAccount(user('alice', { listenBrainzUsername: 'alice-lb' }))).toBe(
      true,
    )
  })

  it('is true for the token-only profile among two', () => {
    const users = [user('alice'), user('bob', { hasListenBrainzToken: true })]

    expect(users.map(hasOwnListenBrainzAccount)).toEqual([false, true])
  })
})

describe('scrobbleTarget', () => {
  const noGlobal = { hasUsername: false, hasToken: false }
  const globalToken = { hasUsername: true, hasToken: true }

  it('returns undefined for two users without an active listener', () => {
    const users = [
      user('alice', { hasListenBrainzToken: true }),
      user('bob', { hasListenBrainzToken: true }),
    ]

    expect(scrobbleTarget(users, undefined, globalToken)).toBeUndefined()
  })

  it('returns undefined for two users with an unknown active listener', () => {
    const users = [
      user('alice', { hasListenBrainzToken: true }),
      user('bob', { hasListenBrainzToken: true }),
    ]

    expect(scrobbleTarget(users, 'gone', globalToken)).toBeUndefined()
  })

  it('returns the active listener when it has an own token, not users[0]', () => {
    const users = [
      user('alice', { hasListenBrainzToken: true }),
      user('bob', { hasListenBrainzToken: true }),
    ]

    expect(scrobbleTarget(users, 'bob', noGlobal)?.id).toBe('bob')
  })

  it('returns undefined when the active listener has a username but no token', () => {
    const users = [
      user('alice', { hasListenBrainzToken: true }),
      user('bob', { listenBrainzUsername: 'bob-lb' }),
    ]

    expect(scrobbleTarget(users, 'bob', globalToken)).toBeUndefined()
  })

  it('does not fall back to the global token for an active listener without creds among two', () => {
    const users = [user('alice', { hasListenBrainzToken: true }), user('bob')]

    expect(scrobbleTarget(users, 'bob', globalToken)).toBeUndefined()
  })

  it('returns the single user without own creds when a global token exists', () => {
    const users = [user('alice')]

    expect(scrobbleTarget(users, undefined, globalToken)?.id).toBe('alice')
  })

  it('returns undefined for the single user without creds and without a global token', () => {
    expect(scrobbleTarget([user('alice')], undefined, noGlobal)).toBeUndefined()
  })

  it('ignores the global token when the single user has only an own username', () => {
    const users = [user('alice', { listenBrainzUsername: 'alice-lb' })]

    expect(scrobbleTarget(users, 'alice', globalToken)).toBeUndefined()
  })

  it('returns undefined without users', () => {
    expect(scrobbleTarget([], undefined, globalToken)).toBeUndefined()
  })
})

const globalToken = { hasUsername: false, hasToken: true }

describe('scrobblingToggleAvailable', () => {
  const noGlobal = { hasUsername: false, hasToken: false }

  it('is true with a global token and no users', () => {
    expect(scrobblingToggleAvailable([], { hasUsername: false, hasToken: true })).toBe(true)
  })

  it('is true when only a later user has a token', () => {
    const users = [
      user('alice', { listenBrainzUsername: 'alice-lb' }),
      user('bob', { hasListenBrainzToken: true }),
    ]

    expect(scrobblingToggleAvailable(users, noGlobal)).toBe(true)
  })

  it('is false when nobody has a token, even with usernames', () => {
    const users = [user('alice', { listenBrainzUsername: 'alice-lb' })]

    expect(scrobblingToggleAvailable(users, { hasUsername: true, hasToken: false })).toBe(false)
  })

  it('is false without a global token and no users', () => {
    expect(scrobblingToggleAvailable([], noGlobal)).toBe(false)
  })

  it('is false for two profiles without tokens despite a global token', () => {
    const users = givenUsers('alice', 'bob')

    expect(scrobblingToggleAvailable(users, globalToken)).toBe(false)
  })

  it('is false for a single username-only profile despite a global token', () => {
    const users = [user('alice', { listenBrainzUsername: 'alice-lb' })]

    expect(scrobblingToggleAvailable(users, globalToken)).toBe(false)
  })

  it('is true for a single profile without credentials and a global token', () => {
    expect(scrobblingToggleAvailable(givenUsers('alice'), globalToken)).toBe(true)
  })

  it('is false for a single profile without credentials and no global token', () => {
    expect(scrobblingToggleAvailable(givenUsers('alice'), noGlobal)).toBe(false)
  })

  it('is true when only the second of two profiles has a token', () => {
    const users = [user('alice'), user('bob', { hasListenBrainzToken: true })]

    expect(scrobblingToggleAvailable(users, noGlobal)).toBe(true)
  })
})

describe('scrobbleTargetLine', () => {
  it('is hidden with a single profile, even when it scrobbles', () => {
    const users = [user('alice', { hasListenBrainzToken: true })]

    expect(scrobbleTargetLine(users, 'alice', globalToken)).toEqual({ kind: 'hidden' })
  })

  it('is hidden without profiles', () => {
    expect(scrobbleTargetLine([], undefined, globalToken)).toEqual({ kind: 'hidden' })
  })

  it('names the active listener with an own token', () => {
    const users = [
      user('alice', { hasListenBrainzToken: true }),
      user('bob', { hasListenBrainzToken: true }),
    ]

    expect(scrobbleTargetLine(users, 'bob', NO_GLOBAL_LISTENBRAINZ)).toEqual({
      kind: 'user',
      name: 'Name of bob',
    })
  })

  it('reports nobody when the active listener has no token, ignoring the global one', () => {
    const users = [user('alice', { hasListenBrainzToken: true }), user('bob')]

    expect(scrobbleTargetLine(users, 'bob', globalToken)).toEqual({ kind: 'nobody' })
  })

  it('reports nobody without an active listener', () => {
    const users = [user('alice', { hasListenBrainzToken: true }), user('bob')]

    expect(scrobbleTargetLine(users, undefined, globalToken)).toEqual({ kind: 'nobody' })
  })
})

describe('showListenBrainzSetupHint', () => {
  it('shows the hint without a username when the feature is on', () => {
    expect(showListenBrainzSetupHint({ hasUsername: false, hasToken: true }, true)).toBe(true)
  })

  it('hides the hint with a username', () => {
    expect(showListenBrainzSetupHint({ hasUsername: true, hasToken: false }, true)).toBe(false)
  })

  it('hides the hint when the feature is off', () => {
    expect(showListenBrainzSetupHint(NO_GLOBAL_LISTENBRAINZ, false)).toBe(false)
  })
})

describe('toGlobalListenBrainz', () => {
  it('maps a username and token', () => {
    expect(
      toGlobalListenBrainz({ listenBrainzUsername: 'me', hasListenBrainzToken: true }),
    ).toEqual({ hasUsername: true, hasToken: true })
  })

  it('treats a blank username and missing token as absent', () => {
    expect(toGlobalListenBrainz({ listenBrainzUsername: '  ' })).toEqual(NO_GLOBAL_LISTENBRAINZ)
  })

  it('reports a token without username', () => {
    expect(toGlobalListenBrainz({ hasListenBrainzToken: true })).toEqual({
      hasUsername: false,
      hasToken: true,
    })
  })
})

describe('toListenBrainzUpdate', () => {
  const draft = (listenBrainzUsername: string, listenBrainzToken = ''): ProfileDraft => ({
    name: 'ignored',
    listenBrainzUsername,
    listenBrainzToken,
  })

  it('returns undefined when nothing changed and no token was entered', () => {
    const current = user('alice', { listenBrainzUsername: 'alice-lb' })

    expect(toListenBrainzUpdate(current, draft(' alice-lb ', '  '))).toBeUndefined()
  })

  it('sends only the trimmed username when it changed', () => {
    const current = user('alice', { listenBrainzUsername: 'alice-lb' })

    expect(toListenBrainzUpdate(current, draft(' new-lb '))).toEqual({ username: 'new-lb' })
  })

  it('sends an empty username to clear an existing one', () => {
    const current = user('alice', { listenBrainzUsername: 'alice-lb' })

    expect(toListenBrainzUpdate(current, draft('  '))).toEqual({ username: '' })
  })

  it('sends only the trimmed token when the username is unchanged', () => {
    const current = user('alice', { listenBrainzUsername: 'alice-lb' })

    expect(toListenBrainzUpdate(current, draft('alice-lb', ' tok '))).toEqual({ token: 'tok' })
  })

  it('sends username and token for a user without username', () => {
    expect(toListenBrainzUpdate(user('alice'), draft('lb', 'tok'))).toEqual({
      username: 'lb',
      token: 'tok',
    })
  })

  it('returns undefined for a user without username and an empty draft', () => {
    expect(toListenBrainzUpdate(user('alice'), draft(''))).toBeUndefined()
  })
})

const user = (id: string, overrides: Partial<Omit<UserSummary, 'id'>> = {}): UserSummary => ({
  id,
  name: `Name of ${id}`,
  hasListenBrainzToken: false,
  ...overrides,
})

const givenUsers = (...ids: readonly string[]): readonly UserSummary[] =>
  ids.map((id) => ({
    id,
    name: `Name of ${id}`,
    hasListenBrainzToken: false,
  }))
