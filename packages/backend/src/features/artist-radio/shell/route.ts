import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { buildArtistRadioSeeds } from "../core/service.js";
import { normalizeArtist } from "../../../infrastructure/normalizeArtist.js";
import { recordUserTransportCommand } from "../../../infrastructure/transport-commands.js";
import { getTrackUrlKey } from "../../radio-mode/core/identity.js";
import {
  clearRadioModeContexts,
  getRadioMarks,
  setRadioMarks,
} from "../../radio-mode/shell/radio-state.js";
import {
  clampRadioUrlsToLmsQueue,
  recordRadioStart,
} from "../../radio-mode/shell/start-pipeline.js";

const StartArtistRadioBodySchema = z.object({
  artistName: z.string().trim().min(1, "Artist name is required"),
});

export const createArtistRadioRoute = (
  fastify: FastifyInstance,
  lmsClient: LmsClient,
  discoveryClient: DiscoveryClient,
): void => {
  fastify.post<{ readonly Body: unknown }>(
    "/api/artist-radio/start",
    async (
      request: FastifyRequest<{ readonly Body: unknown }>,
      reply: FastifyReply,
    ) => {
      const bodyValidation = StartArtistRadioBodySchema.safeParse(request.body);
      if (!bodyValidation.success) {
        return reply
          .code(400)
          .send({ message: "Artist name is required", code: "INVALID_INPUT" });
      }

      const { artistName } = bodyValidation.data;

      const [artistTopTracksResult, similarArtistsResult] = await Promise.all([
        discoveryClient.getArtistTopTracks(artistName, 4),
        discoveryClient.getSimilarArtists(artistName, 8),
      ]);

      if (!artistTopTracksResult.ok && !similarArtistsResult.ok) {
        return reply.code(503).send({
          message: "Discovery not reachable",
          code: "DISCOVERY_UNAVAILABLE",
        });
      }

      const seedArtistTopTracks = artistTopTracksResult.ok
        ? artistTopTracksResult.value
        : [];
      const similarArtists = similarArtistsResult.ok
        ? similarArtistsResult.value
        : [];

      const similarArtistTopTracksEntries = await Promise.all(
        similarArtists.map(async (a) => {
          const r = await discoveryClient.getArtistTopTracks(a.name, 2);
          return [a.name, r.ok ? r.value : []] as const;
        }),
      );
      const similarArtistTopTracks = new Map(similarArtistTopTracksEntries);

      const seeds = buildArtistRadioSeeds(
        seedArtistTopTracks,
        artistName,
        similarArtists,
        similarArtistTopTracks,
      );

      if (seeds.length === 0) {
        return reply.code(404).send({
          message: "No tracks found for this artist",
          code: "NOT_FOUND",
        });
      }

      const searchResults = await Promise.all(
        seeds.map(async (seed) => {
          const query =
            seed.name !== "" ? `${seed.artist} ${seed.name}` : seed.artist;
          const result = await lmsClient.search(query);
          if (!result.ok) {
            return undefined;
          }
          const norm = normalizeArtist(seed.artist);
          const match = result.value.tracks.find((t) => {
            const r = normalizeArtist(t.artist);
            return r.includes(norm) || norm.includes(r);
          });
          if (match !== undefined && match.url.length > 0) {
            return { url: match.url, artist: seed.artist };
          }
          return undefined;
        }),
      );

      const playable = searchResults
        .filter((found) => found !== undefined)
        .filter(
          (found, index, all) =>
            all.findIndex(
              (other) => getTrackUrlKey(other) === getTrackUrlKey(found),
            ) === index,
        )
        .slice(0, 12);
      const playableUrls = playable.map((found) => found.url);

      if (playableUrls.length === 0) {
        return reply.code(404).send({
          message: "No playable tracks found in library",
          code: "NOT_FOUND",
        });
      }

      const firstUrl = playableUrls[0];
      if (firstUrl === undefined) {
        return reply.code(404).send({
          message: "No playable tracks found in library",
          code: "NOT_FOUND",
        });
      }

      recordUserTransportCommand();
      const previousMarks = getRadioMarks();
      recordRadioStart(
        playableUrls,
        playable.map((found) => found.artist),
      );
      const playResult = await lmsClient.play(firstUrl);
      if (!playResult.ok) {
        setRadioMarks(previousMarks);
        return reply.code(503).send({
          message: "LMS not reachable",
          code: "LMS_UNREACHABLE",
        });
      }
      clearRadioModeContexts();

      const addResults = await Promise.all(
        playableUrls.slice(1).map((url) => lmsClient.addToQueue(url)),
      );
      if (addResults.some((addResult) => !addResult.ok)) {
        await clampRadioUrlsToLmsQueue(lmsClient);
      }

      return reply
        .code(200)
        .send({ artistName, tracksAdded: playableUrls.length });
    },
  );
};
