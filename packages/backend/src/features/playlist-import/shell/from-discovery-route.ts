import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { loadConfig } from "../../../infrastructure/config/index.js";
import type { ListenBrainzCredentials } from "../../../adapters/discovery-client/index.js";
import { requestListenBrainzCredentials } from "../../users/index.js";
import { parsePlaylistName } from "../../playlists/core/service.js";
import type { ParsedTrack } from "@signalform/shared";
import { resolveWithMissing } from "./resolve-with-missing.js";
import { playQueueAndMaybeSave } from "./play-and-save.js";

const MAX_CANDIDATE_LIMIT = 200;
const DEFAULT_CANDIDATE_LIMIT = 50;

const baseFields = {
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_CANDIDATE_LIMIT)
    .default(DEFAULT_CANDIDATE_LIMIT),
  name: z.string().optional(),
};

const FromDiscoveryBodySchema = z.discriminatedUnion("source", [
  z
    .object({
      source: z.literal("top-tracks"),
      period: z
        .enum(["7day", "1month", "12month", "overall"])
        .default("overall"),
      ...baseFields,
    })
    .strict(),
  z.object({ source: z.literal("loved"), ...baseFields }).strict(),
  z
    .object({
      source: z.literal("tag"),
      tag: z.string().trim().min(1),
      ...baseFields,
    })
    .strict(),
  z
    .object({
      source: z.literal("artist"),
      artist: z.string().trim().min(1),
      ...baseFields,
    })
    .strict(),
  z.object({ source: z.literal("recommended"), ...baseFields }).strict(),
]);

type FromDiscoveryBody = z.infer<typeof FromDiscoveryBodySchema>;

type CandidateFetchResult =
  | { readonly ok: true; readonly value: readonly ParsedTrack[] }
  | { readonly ok: false; readonly status: number; readonly error: string };

const fetchCandidates = async (
  body: FromDiscoveryBody,
  credentials: ListenBrainzCredentials,
  discoveryClient: DiscoveryClient,
): Promise<CandidateFetchResult> => {
  if (body.source === "tag") {
    const result = await discoveryClient.getTagTopTracks(
      body.tag,
      1,
      body.limit,
    );
    if (!result.ok) {
      return { ok: false, status: 503, error: "Discovery unavailable" };
    }
    return { ok: true, value: result.value };
  }

  if (body.source === "artist") {
    const result = await discoveryClient.getArtistTopTracks(
      body.artist,
      body.limit,
    );
    if (!result.ok) {
      return { ok: false, status: 503, error: "Discovery unavailable" };
    }
    return { ok: true, value: result.value };
  }

  const { username } = credentials;
  if (username === undefined) {
    return {
      ok: false,
      status: 400,
      error: "No ListenBrainz username configured",
    };
  }

  const result =
    body.source === "top-tracks"
      ? await discoveryClient.getUserTopTracks(
          username,
          body.period,
          body.limit,
        )
      : body.source === "loved"
        ? await discoveryClient.getUserLovedTracks(username, body.limit)
        : await discoveryClient.getRecommendedTracks(username, body.limit);
  if (!result.ok) {
    return { ok: false, status: 503, error: "Discovery unavailable" };
  }
  return { ok: true, value: result.value };
};

export const createDiscoveryPlaylistRoute = (
  fastify: FastifyInstance,
  lmsClient: LmsClient,
  discoveryClient: DiscoveryClient,
): void => {
  fastify.post<{ readonly Body: unknown }>(
    "/api/playlists/from-discovery",
    async (request, reply) => {
      const parsedBody = FromDiscoveryBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.code(400).send({ error: "Invalid import request" });
      }
      const body = parsedBody.data;

      const rawName = body.name;
      const parsedName =
        rawName === undefined ? undefined : parsePlaylistName(rawName);
      if (parsedName !== undefined && !parsedName.ok) {
        return reply.code(400).send({ error: parsedName.error.message });
      }
      const name = parsedName?.ok ? parsedName.value : undefined;

      const configResult = loadConfig();
      if (!configResult.ok) {
        return reply.code(400).send({ error: "Configuration unavailable" });
      }
      const candidatesResult = await fetchCandidates(
        body,
        requestListenBrainzCredentials(configResult.value, request.headers),
        discoveryClient,
      );
      if (!candidatesResult.ok) {
        return reply
          .code(candidatesResult.status)
          .send({ error: candidatesResult.error });
      }
      const candidates = candidatesResult.value;
      const totalCandidates = candidates.length;

      if (totalCandidates === 0) {
        return reply
          .code(200)
          .send({ imported: 0, missing: [], totalCandidates: 0 });
      }

      const { playableUrls, missing } = await resolveWithMissing(
        lmsClient,
        candidates,
      );

      if (playableUrls.length === 0) {
        return reply.code(200).send({ imported: 0, missing, totalCandidates });
      }

      const queued = await playQueueAndMaybeSave(
        request,
        reply,
        lmsClient,
        playableUrls,
        name,
      );
      if (typeof queued !== "number") {
        return queued;
      }

      return reply.code(200).send({
        imported: queued,
        missing,
        totalCandidates,
      });
    },
  );
};
