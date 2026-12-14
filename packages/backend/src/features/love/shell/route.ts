import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Result } from "@signalform/shared";
import { loadConfig } from "../../../infrastructure/config/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { requestListenBrainzCredentials } from "../../users/index.js";

const LoveBodySchema = z.object({
  artist: z.string().min(1),
  track: z.string().min(1),
});

type LoveRequestContext = {
  readonly token: string;
  readonly track: { readonly artist: string; readonly track: string };
};

/**
 * Sends the error response itself and returns `undefined` when validation,
 * config loading or the ListenBrainz token check fails.
 */
const resolveLoveRequestContext = (
  request: FastifyRequest<{ readonly Body: unknown }>,
  reply: FastifyReply,
): LoveRequestContext | undefined => {
  const validation = LoveBodySchema.safeParse(request.body);
  if (!validation.success) {
    reply.code(400).send({ error: "Invalid request body" });
    return undefined;
  }

  const configResult = loadConfig();
  if (!configResult.ok) {
    reply.code(500).send({ error: "Failed to load configuration" });
    return undefined;
  }

  const { token } = requestListenBrainzCredentials(
    configResult.value,
    request.headers,
  );
  if (token === undefined) {
    reply.code(400).send({ error: "No ListenBrainz token configured" });
    return undefined;
  }

  return {
    token,
    track: { artist: validation.data.artist, track: validation.data.track },
  };
};

const respondToLoveAction = async (
  request: FastifyRequest<{ readonly Body: unknown }>,
  reply: FastifyReply,
  action: (context: LoveRequestContext) => Promise<Result<void, unknown>>,
  failureMessage: string,
): Promise<FastifyReply> => {
  const context = resolveLoveRequestContext(request, reply);
  if (context === undefined) {
    return reply;
  }

  const result = await action(context);
  if (!result.ok) {
    return reply.code(502).send({ error: failureMessage });
  }

  return reply.code(204).send();
};

export const createLoveRoute = (
  server: FastifyInstance,
  discoveryClient: DiscoveryClient,
): void => {
  server.post<{ readonly Body: unknown }>(
    "/api/love",
    async (
      request: FastifyRequest<{ readonly Body: unknown }>,
      reply: FastifyReply,
    ) =>
      respondToLoveAction(
        request,
        reply,
        (context) => discoveryClient.love(context.token, context.track),
        "Failed to love track on ListenBrainz",
      ),
  );

  server.delete<{ readonly Body: unknown }>(
    "/api/love",
    async (
      request: FastifyRequest<{ readonly Body: unknown }>,
      reply: FastifyReply,
    ) =>
      respondToLoveAction(
        request,
        reply,
        (context) => discoveryClient.unlove(context.token, context.track),
        "Failed to unlove track on ListenBrainz",
      ),
  );
};
