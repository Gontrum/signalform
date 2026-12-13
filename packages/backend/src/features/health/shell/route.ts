/**
 * Health Route — Imperative Shell
 *
 * Registers GET /health. Performs the I/O (probes LMS via getCurrentTime,
 * reads the Last.fm circuit state and Pro-Required flag) and delegates evaluation to the pure
 * health core (toLmsStatus / toLastFmStatus / evaluateHealth).
 */

import type { FastifyInstance } from "fastify";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import type { CircuitBreakerLastFmClient } from "../../../adapters/lastfm-client/index.js";
import {
  evaluateHealth,
  toLastFmStatus,
  toLmsStatus,
} from "../core/service.js";

export const createHealthRoute = (
  fastify: FastifyInstance,
  lmsClient: LmsClient,
  lastFmClient: Pick<
    CircuitBreakerLastFmClient,
    "getCircuitState" | "isProRequired"
  >,
): void => {
  fastify.get("/health", async (_request, reply) => {
    const probe = await lmsClient.getCurrentTime();
    const lastFmStatus = toLastFmStatus(
      lastFmClient.getCircuitState(),
      lastFmClient.isProRequired(),
    );
    const result = evaluateHealth(toLmsStatus(probe.ok), lastFmStatus);
    const { httpStatus, ...body } = result;
    await reply.status(httpStatus).send(body);
  });
};
