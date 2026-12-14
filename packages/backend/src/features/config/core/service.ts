import { isConfigured } from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/index.js";
import type { UserProfile } from "../../users/core/service.js";

type ConfigUpdate = {
  readonly lmsHost?: string;
  readonly lmsPort?: number;
  /** `null` clears the stored MAC address; absent leaves it unchanged. */
  readonly lmsMacAddress?: string | null;
  readonly playerId?: string;
  readonly fanartApiKey?: string;
  readonly language?: AppConfig["language"];
  readonly discogsToken?: string;
  readonly listenBrainzUsername?: string;
  readonly listenBrainzToken?: string;
  readonly personalRadioEnabled?: boolean;
  readonly scrobblingEnabled?: boolean;
  readonly personalRadioDiscovery?: number;
};

type PublicConfig = {
  readonly lmsHost: string;
  readonly lmsPort: number;
  readonly lmsMacAddress?: string;
  readonly playerId: string;
  readonly hasFanartKey: boolean;
  readonly hasDiscogsToken: boolean;
  readonly listenBrainzUsername?: string;
  readonly hasListenBrainzToken: boolean;
  readonly isConfigured: boolean;
  readonly configuredAt: AppConfig["configuredAt"];
  readonly language: AppConfig["language"];
  readonly personalRadioEnabled: boolean;
  readonly scrobblingEnabled: boolean;
  readonly personalRadioDiscovery: number;
};

type ListenBrainzCredentials = {
  readonly username?: string;
  readonly token?: string;
};

const nonBlank = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};

export const listenBrainzCredentials = (
  config: Pick<AppConfig, "listenBrainzUsername" | "listenBrainzToken">,
): ListenBrainzCredentials => {
  const username = nonBlank(config.listenBrainzUsername);
  const token = nonBlank(config.listenBrainzToken);
  return {
    ...(username !== undefined ? { username } : {}),
    ...(token !== undefined ? { token } : {}),
  };
};

const ownListenBrainzCredentials = (
  user: UserProfile,
): ListenBrainzCredentials => {
  const username = nonBlank(user.listenBrainzUsername);
  const token = nonBlank(user.listenBrainzToken);
  return {
    ...(username !== undefined ? { username } : {}),
    ...(token !== undefined ? { token } : {}),
  };
};

/** The global account only applies while the install has at most one profile. */
export const effectiveListenBrainzCredentials = (
  config: Pick<
    AppConfig,
    "listenBrainzUsername" | "listenBrainzToken" | "users"
  >,
  user: UserProfile | undefined,
): ListenBrainzCredentials => {
  const own = user !== undefined ? ownListenBrainzCredentials(user) : undefined;
  if (
    own !== undefined &&
    (own.username !== undefined || own.token !== undefined)
  ) {
    return own;
  }
  return (config.users?.length ?? 0) <= 1
    ? listenBrainzCredentials(config)
    : {};
};

/** Returns config safe to expose in API responses — API keys masked. */
export const maskConfig = (config: AppConfig): PublicConfig => ({
  lmsHost: config.lmsHost,
  lmsPort: config.lmsPort,
  ...(config.lmsMacAddress !== undefined
    ? { lmsMacAddress: config.lmsMacAddress }
    : {}),
  playerId: config.playerId,
  hasFanartKey: config.fanartApiKey.trim().length > 0,
  hasDiscogsToken:
    config.discogsToken !== undefined && config.discogsToken.trim().length > 0,
  ...(config.listenBrainzUsername !== undefined
    ? { listenBrainzUsername: config.listenBrainzUsername }
    : {}),
  hasListenBrainzToken: listenBrainzCredentials(config).token !== undefined,
  isConfigured: isConfigured(config),
  configuredAt: config.configuredAt,
  language: config.language,
  personalRadioEnabled: config.personalRadioEnabled,
  scrobblingEnabled: config.scrobblingEnabled,
  personalRadioDiscovery: config.personalRadioDiscovery,
});

/** Treats an empty (or whitespace-only) MAC like `null` — a clear request. */
export const normalizeLmsMacAddress = (
  value: string | null | undefined,
): string | null | undefined =>
  typeof value === "string" && value.trim() === "" ? null : value;

/** `null` clears the value, `undefined` keeps the existing one. */
const resolveNullable = (
  update: string | null | undefined,
  existing: string | undefined,
): string | undefined => (update === null ? undefined : (update ?? existing));

export const mergeConfigUpdate = (
  existingConfig: AppConfig,
  updates: ConfigUpdate,
): AppConfig => ({
  lmsHost: updates.lmsHost ?? existingConfig.lmsHost,
  lmsPort: updates.lmsPort ?? existingConfig.lmsPort,
  lmsMacAddress: resolveNullable(
    updates.lmsMacAddress,
    existingConfig.lmsMacAddress,
  ),
  playerId: updates.playerId ?? existingConfig.playerId,
  fanartApiKey:
    updates.fanartApiKey !== undefined
      ? updates.fanartApiKey
      : existingConfig.fanartApiKey,
  language: updates.language ?? existingConfig.language,
  discogsToken:
    updates.discogsToken !== undefined
      ? updates.discogsToken
      : existingConfig.discogsToken,
  listenBrainzUsername:
    updates.listenBrainzUsername !== undefined
      ? updates.listenBrainzUsername
      : existingConfig.listenBrainzUsername,
  listenBrainzToken:
    updates.listenBrainzToken !== undefined
      ? updates.listenBrainzToken
      : existingConfig.listenBrainzToken,
  personalRadioEnabled:
    updates.personalRadioEnabled ?? existingConfig.personalRadioEnabled,
  scrobblingEnabled:
    updates.scrobblingEnabled ?? existingConfig.scrobblingEnabled,
  personalRadioDiscovery:
    updates.personalRadioDiscovery ?? existingConfig.personalRadioDiscovery,
  ...(existingConfig.users !== undefined
    ? { users: existingConfig.users }
    : {}),
});
