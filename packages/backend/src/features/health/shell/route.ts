/**
 * Health Route — Imperative Shell
 *
 * Registers GET /health. Probes LMS via getCurrentTime and delegates
 * evaluation to the pure health core (toLmsStatus / evaluateHealth).
 */

import type { FastifyInstance } from "fastify";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import { evaluateHealth, toLmsStatus } from "../core/service.js";

export const createHealthRoute = (
  fastify: FastifyInstance,
  lmsClient: LmsClient,
): void => {
  fastify.get("/health", async (_request, reply) => {
    const probe = await lmsClient.getCurrentTime();
    const { httpStatus, ...body } = evaluateHealth(toLmsStatus(probe.ok));
    await reply.status(httpStatus).send(body);
  });
};
