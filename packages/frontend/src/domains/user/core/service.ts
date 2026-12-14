export type UserSummary = {
  readonly id: string
  readonly name: string
  readonly listenBrainzUsername?: string
  readonly hasListenBrainzToken: boolean
}

export const resolveSelectedUser = (
  users: readonly UserSummary[],
  storedId: string | undefined,
): string | undefined => {
  if (storedId !== undefined && users.some((user) => user.id === storedId)) {
    return storedId
  }

  return users.length === 1 ? users[0]?.id : undefined
}

export const needsSelection = (
  users: readonly UserSummary[],
  selectedId: string | undefined,
): boolean => {
  return users.length > 1 && selectedId === undefined
}

export type ListenBrainzAvailability = {
  readonly hasUsername: boolean
  readonly hasToken: boolean
}

export const NO_GLOBAL_LISTENBRAINZ: ListenBrainzAvailability = {
  hasUsername: false,
  hasToken: false,
}

const ownListenBrainzAvailability = (user: UserSummary): ListenBrainzAvailability => ({
  hasUsername: (user.listenBrainzUsername?.trim() ?? '').length > 0,
  hasToken: user.hasListenBrainzToken,
})

export const hasOwnListenBrainzAccount = (user: UserSummary): boolean => {
  const own = ownListenBrainzAvailability(user)
  return own.hasUsername || own.hasToken
}

export const listenBrainzAvailability = (
  users: readonly UserSummary[],
  selectedId: string | undefined,
  global: ListenBrainzAvailability,
): ListenBrainzAvailability => {
  const selected = users.find((user) => user.id === selectedId)
  if (selected !== undefined && hasOwnListenBrainzAccount(selected)) {
    return ownListenBrainzAvailability(selected)
  }

  return users.length <= 1 ? global : NO_GLOBAL_LISTENBRAINZ
}

const resolveActiveListener = (
  users: readonly UserSummary[],
  activeListenerId: string | undefined,
): UserSummary | undefined =>
  users.find((user) => user.id === activeListenerId) ?? (users.length === 1 ? users[0] : undefined)

export const scrobbleTarget = (
  users: readonly UserSummary[],
  activeListenerId: string | undefined,
  global: ListenBrainzAvailability,
): UserSummary | undefined => {
  const target = resolveActiveListener(users, activeListenerId)
  if (target === undefined) {
    return undefined
  }

  return listenBrainzAvailability(users, target.id, global).hasToken ? target : undefined
}

export const scrobblingToggleAvailable = (
  users: readonly UserSummary[],
  global: ListenBrainzAvailability,
): boolean =>
  users.length === 0
    ? global.hasToken
    : users.some((user) => listenBrainzAvailability(users, user.id, global).hasToken)

export type ScrobbleTargetLine =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'nobody' }
  | { readonly kind: 'user'; readonly name: string }

export const scrobbleTargetLine = (
  users: readonly UserSummary[],
  activeListenerId: string | undefined,
  global: ListenBrainzAvailability,
): ScrobbleTargetLine => {
  if (users.length < 2) {
    return { kind: 'hidden' }
  }

  const target = scrobbleTarget(users, activeListenerId, global)
  return target === undefined ? { kind: 'nobody' } : { kind: 'user', name: target.name }
}

export const showListenBrainzSetupHint = (
  availability: ListenBrainzAvailability,
  featureEnabled: boolean,
): boolean => featureEnabled && !availability.hasUsername

export type GlobalListenBrainzConfig = {
  readonly listenBrainzUsername?: string
  readonly hasListenBrainzToken?: boolean
}

export const toGlobalListenBrainz = (
  config: GlobalListenBrainzConfig,
): ListenBrainzAvailability => ({
  hasUsername: (config.listenBrainzUsername?.trim() ?? '') !== '',
  hasToken: config.hasListenBrainzToken === true,
})

export type ProfileDraft = {
  readonly name: string
  readonly listenBrainzUsername: string
  readonly listenBrainzToken: string
}

export type ListenBrainzCredentialsUpdate = {
  readonly username?: string
  readonly token?: string
}

export const toListenBrainzUpdate = (
  user: UserSummary,
  draft: ProfileDraft,
): ListenBrainzCredentialsUpdate | undefined => {
  const username = draft.listenBrainzUsername.trim()
  const token = draft.listenBrainzToken.trim()
  const usernameChanged = username !== (user.listenBrainzUsername ?? '')
  if (!usernameChanged && token === '') {
    return undefined
  }

  return {
    ...(usernameChanged ? { username } : {}),
    ...(token === '' ? {} : { token }),
  }
}
