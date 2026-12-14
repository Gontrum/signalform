import { err, ok, type Result } from "@signalform/shared";

export type UserProfile = {
  readonly id: string;
  readonly name: string;
  readonly listenBrainzUsername?: string;
  readonly listenBrainzToken?: string;
};

export type UsersError = {
  readonly type: "USER_NOT_FOUND" | "INVALID_NAME";
  readonly message: string;
};

export type MaskedUser = {
  readonly id: string;
  readonly name: string;
  readonly listenBrainzUsername?: string;
  readonly hasListenBrainzToken: boolean;
};

export type ListenBrainzCredentialsUpdate = {
  readonly username?: string;
  readonly token?: string;
};

const userNotFound = (id: string): UsersError => ({
  type: "USER_NOT_FOUND",
  message: `No user with id "${id}"`,
});

const invalidName = (): UsersError => ({
  type: "INVALID_NAME",
  message: "User name must not be empty",
});

const nonBlank = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};

export const findUserById = (
  users: readonly UserProfile[],
  id: string,
): UserProfile | undefined => users.find((user) => user.id === id);

/**
 * Falls back only to the sole user: with several profiles, guessing one
 * would act on another person's account.
 */
const matchOrSoleUser = (
  users: readonly UserProfile[],
  id: string | undefined,
): UserProfile | undefined => {
  const matched = id === undefined ? undefined : findUserById(users, id);
  return matched ?? (users.length === 1 ? users[0] : undefined);
};

export const resolveRequestUser = (
  users: readonly UserProfile[],
  headerValue: string | undefined,
): UserProfile | undefined => matchOrSoleUser(users, headerValue);

export const resolveActiveUser = (
  users: readonly UserProfile[],
  activeId: string | undefined,
): UserProfile | undefined => matchOrSoleUser(users, activeId);

export const addUser = (
  users: readonly UserProfile[],
  name: string,
  id: string,
): Result<readonly UserProfile[], UsersError> => {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return err(invalidName());
  }
  return ok([...users, { id, name: trimmed }]);
};

export const renameUser = (
  users: readonly UserProfile[],
  id: string,
  name: string,
): Result<readonly UserProfile[], UsersError> => {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return err(invalidName());
  }
  if (findUserById(users, id) === undefined) {
    return err(userNotFound(id));
  }
  return ok(
    users.map((user) => (user.id === id ? { ...user, name: trimmed } : user)),
  );
};

export const removeUser = (
  users: readonly UserProfile[],
  id: string,
): Result<readonly UserProfile[], UsersError> => {
  if (findUserById(users, id) === undefined) {
    return err(userNotFound(id));
  }
  return ok(users.filter((user) => user.id !== id));
};

const applyCredentials = (
  user: UserProfile,
  update: ListenBrainzCredentialsUpdate,
): UserProfile => {
  const username =
    update.username !== undefined
      ? nonBlank(update.username)
      : user.listenBrainzUsername;
  const token =
    update.token !== undefined
      ? nonBlank(update.token)
      : user.listenBrainzToken;
  return {
    id: user.id,
    name: user.name,
    ...(username !== undefined ? { listenBrainzUsername: username } : {}),
    ...(token !== undefined ? { listenBrainzToken: token } : {}),
  };
};

/** `undefined` keeps a field, a blank string clears it. */
export const setUserListenBrainzCredentials = (
  users: readonly UserProfile[],
  id: string,
  update: ListenBrainzCredentialsUpdate,
): Result<readonly UserProfile[], UsersError> => {
  if (findUserById(users, id) === undefined) {
    return err(userNotFound(id));
  }
  return ok(
    users.map((user) =>
      user.id === id ? applyCredentials(user, update) : user,
    ),
  );
};

export const maskUser = (user: UserProfile): MaskedUser => ({
  id: user.id,
  name: user.name,
  ...(user.listenBrainzUsername !== undefined
    ? { listenBrainzUsername: user.listenBrainzUsername }
    : {}),
  hasListenBrainzToken: nonBlank(user.listenBrainzToken) !== undefined,
});

export const maskUsers = (
  users: readonly UserProfile[],
): readonly MaskedUser[] => users.map(maskUser);

/**
 * Returns the id of the user claiming the active-listener slot, or
 * `undefined`: only successful (< 400) POSTs to a claim path with a header
 * matching an existing user qualify.
 */
export const shouldClaimListener = (input: {
  readonly method: string;
  readonly statusCode: number;
  readonly path: string;
  readonly headerValue: string | undefined;
  readonly users: readonly UserProfile[];
  readonly claimPaths: readonly string[];
}): string | undefined => {
  if (input.method !== "POST" || input.statusCode >= 400) {
    return undefined;
  }

  const path = input.path.split("?")[0];
  if (path === undefined || !input.claimPaths.includes(path)) {
    return undefined;
  }

  if (input.headerValue === undefined) {
    return undefined;
  }

  return findUserById(input.users, input.headerValue) !== undefined
    ? input.headerValue
    : undefined;
};
