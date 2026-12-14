import type { AppConfig } from "../../../infrastructure/config/index.js";
import type { UserProfile } from "../core/service.js";

export const ALICE: UserProfile = {
  id: "u-alice",
  name: "Alice",
  listenBrainzUsername: "alice-lb",
  listenBrainzToken: "alice-token",
};

export const BOB: UserProfile = {
  id: "u-bob",
  name: "Bob",
  listenBrainzUsername: "bob-lb",
  listenBrainzToken: "bob-token",
};

export const INNA: UserProfile = { id: "u-inna", name: "Inna" };

export const GLOBAL_LB_USERNAME = "global-lb";
export const GLOBAL_LB_TOKEN = "global-token";

export const makeUsersConfig = (
  users: readonly UserProfile[],
  overrides: Partial<AppConfig> = {},
): AppConfig => ({
  lmsHost: "localhost",
  lmsPort: 9000,
  playerId: "00:00:00:00:00:00",
  fanartApiKey: "",
  language: "en",
  personalRadioEnabled: true,
  scrobblingEnabled: true,
  personalRadioDiscovery: 50,
  listenBrainzUsername: GLOBAL_LB_USERNAME,
  listenBrainzToken: GLOBAL_LB_TOKEN,
  users,
  ...overrides,
});

export const userHeader = (
  user: UserProfile,
): { readonly "x-signalform-user": string } => ({
  "x-signalform-user": user.id,
});
