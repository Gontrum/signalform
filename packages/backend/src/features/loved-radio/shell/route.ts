import type { FastifyInstance } from "fastify";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import type {
  DiscoveryClient,
  UserLovedTrack,
} from "../../../adapters/discovery-client/index.js";
import { loadConfig } from "../../../infrastructure/config/index.js";
import { requestListenBrainzCredentials } from "../../users/index.js";
import {
  setLovedRadioContext,
  setRadioModeEnabledState,
  shuffleWithRandom,
  resolvePlayableUrls,
  playAndQueue,
} from "../../radio-mode/index.js";

const MAX_TRACKS = 8;

export const createLovedRadioRoute = (
  server: FastifyInstance,
  lmsClient: LmsClient,
  discoveryClient: DiscoveryClient,
): void => {
  server.post("/api/loved-radio/start", async (request, reply) => {
    const configResult = loadConfig();
    if (!configResult.ok) {
      return reply.status(400).send({ error: "Configuration unavailable" });
    }
    const config = configResult.value;

    const { username } = requestListenBrainzCredentials(
      config,
      request.headers,
    );
    if (username === undefined) {
      return reply
        .status(400)
        .send({ error: "No ListenBrainz username configured" });
    }

    const lovedTracksResult = await discoveryClient.getUserLovedTracks(
      username,
      200,
    );
    if (!lovedTracksResult.ok) {
      return reply.status(503).send({ error: "Discovery unavailable" });
    }
    if (lovedTracksResult.value.length === 0) {
      return reply.status(404).send({ error: "No loved tracks found" });
    }

    const candidates: readonly UserLovedTrack[] = shuffleWithRandom(
      lovedTracksResult.value,
      Math.random,
    );

    // Collect up to MAX_TRACKS playable URLs via sequential LMS searches
    const { playableUrls, artists } = await resolvePlayableUrls(
      { lmsClient },
      candidates,
      MAX_TRACKS,
    );

    if (playableUrls.length === 0) {
      return reply.status(404).send({ error: "No playable tracks found" });
    }

    const started = await playAndQueue(
      { lmsClient },
      playableUrls,
      artists,
      () => {
        setLovedRadioContext({ username });
        setRadioModeEnabledState(true);
      },
    );
    if (!started.ok) {
      return reply.status(503).send({ error: "LMS unavailable" });
    }

    return reply.status(200).send({ tracksAdded: started.value.tracksAdded });
  });
};
