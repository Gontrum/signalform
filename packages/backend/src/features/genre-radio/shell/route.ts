import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import type {
  DiscoveryClient,
  TagTopTrack,
} from "../../../adapters/discovery-client/index.js";
import {
  setGenreRadioContext,
  setRadioModeEnabledState,
  shuffleWithRandom,
  resolvePlayableUrls,
  playAndQueue,
} from "../../radio-mode/index.js";

const bodySchema = z.object({ genreName: z.string().min(1).max(100) });

const MAX_TRACKS = 8;

export const createGenreRadioRoute = (
  server: FastifyInstance,
  lmsClient: LmsClient,
  discoveryClient: DiscoveryClient,
): void => {
  server.post("/api/genre-radio/start", async (request, reply) => {
    const parseResult = bodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: "Invalid request body" });
    }
    const { genreName } = parseResult.data;

    const tagTracksResult = await discoveryClient.getTagTopTracks(
      genreName,
      1,
      50,
    );
    if (!tagTracksResult.ok) {
      return reply.status(503).send({ error: "Discovery unavailable" });
    }
    if (tagTracksResult.value.length === 0) {
      return reply.status(404).send({ error: "No tracks found for genre" });
    }

    const candidates: readonly TagTopTrack[] = shuffleWithRandom(
      tagTracksResult.value,
      Math.random,
    );

    // Collect up to MAX_TRACKS playable URLs via sequential LMS searches
    const { playableUrls, artists } = await resolvePlayableUrls(
      { lmsClient },
      candidates,
      MAX_TRACKS,
    );

    if (playableUrls.length === 0) {
      return reply
        .status(404)
        .send({ error: "No playable tracks found for genre" });
    }

    const started = await playAndQueue(
      { lmsClient },
      playableUrls,
      artists,
      () => {
        setGenreRadioContext({ genreName, page: 2 });
        setRadioModeEnabledState(true);
      },
    );
    if (!started.ok) {
      return reply.status(503).send({ error: "LMS unavailable" });
    }

    return reply
      .status(200)
      .send({ genreName, tracksAdded: started.value.tracksAdded });
  });
};
