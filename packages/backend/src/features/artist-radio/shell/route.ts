import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import {
  buildArtistRadioSeeds,
  findArtistRadioMatch,
  selectArtistRadioPlayable,
} from "../core/service.js";
import { playAndQueue } from "../../radio-mode/index.js";

const MAX_TRACKS = 12;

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
          return result.ok
            ? findArtistRadioMatch(seed.artist, result.value.tracks)
            : undefined;
        }),
      );

      const playable = selectArtistRadioPlayable(searchResults, MAX_TRACKS);

      if (playable.length === 0) {
        return reply.code(404).send({
          message: "No playable tracks found in library",
          code: "NOT_FOUND",
        });
      }

      const started = await playAndQueue(
        { lmsClient },
        playable.map((found) => found.url),
        playable.map((found) => found.artist),
      );
      if (!started.ok) {
        return reply.code(503).send({
          message: "LMS not reachable",
          code: "LMS_UNREACHABLE",
        });
      }

      return reply
        .code(200)
        .send({ artistName, tracksAdded: started.value.tracksAdded });
    },
  );
};
