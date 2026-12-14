import type { AppConfig } from "../../../infrastructure/config/index.js";
import type { ListenBrainzCredentials } from "../../../adapters/discovery-client/index.js";
import { effectiveListenBrainzCredentials } from "../../config/core/service.js";
import { resolveActiveUser, resolveRequestUser } from "../core/service.js";
import { readUserHeader } from "./active-listener.js";

export const requestListenBrainzCredentials = (
  config: AppConfig,
  headers: Parameters<typeof readUserHeader>[0],
): ListenBrainzCredentials =>
  effectiveListenBrainzCredentials(
    config,
    resolveRequestUser(config.users ?? [], readUserHeader(headers)),
  );

export const activeListenBrainzCredentials = (
  config: AppConfig,
  activeId: string | undefined,
): ListenBrainzCredentials =>
  effectiveListenBrainzCredentials(
    config,
    resolveActiveUser(config.users ?? [], activeId),
  );
