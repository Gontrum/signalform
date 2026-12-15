import type { FastifyInstance } from "fastify";
import { loadConfig } from "../../../infrastructure/config/index.js";
import { shouldClaimListener } from "../core/service.js";

const USER_HEADER = "x-signalform-user";

const CLAIM_PATHS: readonly string[] = [
  "/api/playback/play",
  "/api/playback/resume",
  "/api/playback/play-album",
  "/api/playback/play-track-list",
  "/api/playback/play-tidal-search-album",
  "/api/queue/jump",
  "/api/queue/insert-and-play",
  "/api/artist-radio/start",
  "/api/genre-radio/start",
  "/api/personal-radio/start",
  "/api/loved-radio/start",
  "/api/playlists/from-discovery",
];

type ActiveListenerState = {
  readonly get: () => string | undefined;
  readonly set: (id: string | undefined) => void;
};

const createActiveListenerState = (): ActiveListenerState => {
  const ref = { current: undefined as string | undefined };
  return {
    get: (): string | undefined => ref.current,
    set: (id: string | undefined): void => {
      ref.current = id;
    },
  };
};

const activeListenerState = createActiveListenerState();

export const getActiveListenerId = (): string | undefined =>
  activeListenerState.get();

export const setActiveListenerId = (id: string | undefined): void => {
  activeListenerState.set(id);
};

export const resetActiveListener = (): void => {
  activeListenerState.set(undefined);
};

export const readUserHeader = (headers: {
  readonly [key: string]: string | readonly string[] | undefined;
}): string | undefined => {
  const value = headers[USER_HEADER];
  return typeof value === "string" ? value : undefined;
};

export const registerActiveListenerClaim = (server: FastifyInstance): void => {
  void server.addHook("onResponse", async (request, reply) => {
    // Skips the synchronous config read for the far more frequent GETs.
    if (request.method !== "POST") {
      return;
    }

    const configResult = loadConfig();
    if (!configResult.ok) {
      return;
    }

    const id = shouldClaimListener({
      method: request.method,
      statusCode: reply.statusCode,
      path: request.url,
      headerValue: readUserHeader(request.headers),
      users: configResult.value.users ?? [],
      claimPaths: CLAIM_PATHS,
    });

    if (id !== undefined) {
      setActiveListenerId(id);
    }
  });
};
