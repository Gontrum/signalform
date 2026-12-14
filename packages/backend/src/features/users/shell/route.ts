import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Result } from "@signalform/shared";
import {
  loadConfig,
  saveConfig,
} from "../../../infrastructure/config/index.js";
import type { AppConfig } from "../../../infrastructure/config/index.js";
import {
  addUser,
  findUserById,
  maskUser,
  maskUsers,
  removeUser,
  renameUser,
  setUserListenBrainzCredentials,
  type UserProfile,
  type UsersError,
} from "../core/service.js";
import { getActiveListenerId, setActiveListenerId } from "./active-listener.js";

type IdParams = { readonly id: string };

const MAX_NAME_LENGTH = 64;

const NameBodySchema = z.object({
  name: z.string().trim().max(MAX_NAME_LENGTH),
});

const ActiveBodySchema = z.object({
  userId: z.string().min(1),
});

const ListenBrainzBodySchema = z
  .object({
    username: z.string().optional(),
    token: z.string().optional(),
  })
  .strict();

const usersErrorStatus = (error: UsersError): 400 | 404 =>
  error.type === "USER_NOT_FOUND" ? 404 : 400;

const loadConfigOrReply = (reply: FastifyReply): AppConfig | undefined => {
  const configResult = loadConfig();
  if (!configResult.ok) {
    reply.code(500).send({ error: "Failed to load configuration" });
    return undefined;
  }
  return configResult.value;
};

const parseBodyAndLoadConfig = <T>(
  schema: z.ZodType<T>,
  body: unknown,
  reply: FastifyReply,
): { readonly data: T; readonly config: AppConfig } | undefined => {
  const validation = schema.safeParse(body);
  if (!validation.success) {
    reply.code(400).send({ error: "Invalid request body" });
    return undefined;
  }

  const config = loadConfigOrReply(reply);
  return config === undefined ? undefined : { data: validation.data, config };
};

const parseNameAndLoadConfig = (
  body: unknown,
  reply: FastifyReply,
): { readonly name: string; readonly config: AppConfig } | undefined => {
  const parsed = parseBodyAndLoadConfig(NameBodySchema, body, reply);
  return parsed === undefined
    ? undefined
    : { name: parsed.data.name, config: parsed.config };
};

const applyUsersMutation = (
  reply: FastifyReply,
  config: AppConfig,
  result: Result<readonly UserProfile[], UsersError>,
): readonly UserProfile[] | undefined => {
  if (!result.ok) {
    reply
      .code(usersErrorStatus(result.error))
      .send({ error: result.error.message });
    return undefined;
  }

  const saveResult = saveConfig({ ...config, users: result.value });
  if (!saveResult.ok) {
    reply.code(500).send({ error: "Failed to save configuration" });
    return undefined;
  }

  return result.value;
};

export const createUsersRoute = (server: FastifyInstance): void => {
  server.get("/api/users", async (_request: FastifyRequest, reply) => {
    const config = loadConfigOrReply(reply);
    if (config === undefined) {
      return reply;
    }

    const activeListenerId = getActiveListenerId();
    return reply.code(200).send({
      users: maskUsers(config.users ?? []),
      ...(activeListenerId !== undefined ? { activeListenerId } : {}),
    });
  });

  server.post<{ readonly Body: unknown }>(
    "/api/users",
    async (request, reply) => {
      const parsed = parseNameAndLoadConfig(request.body, reply);
      if (parsed === undefined) {
        return reply;
      }

      const { name, config } = parsed;
      const id = randomUUID();
      const users = applyUsersMutation(
        reply,
        config,
        addUser(config.users ?? [], name, id),
      );
      if (users === undefined) {
        return reply;
      }

      return reply.code(201).send({ id, name: name.trim() });
    },
  );

  server.put<{ readonly Body: unknown }>(
    "/api/users/active",
    async (request, reply) => {
      const parsed = parseBodyAndLoadConfig(
        ActiveBodySchema,
        request.body,
        reply,
      );
      if (parsed === undefined) {
        return reply;
      }

      const {
        data: { userId },
        config,
      } = parsed;
      if (findUserById(config.users ?? [], userId) === undefined) {
        return reply.code(400).send({ error: `No user with id "${userId}"` });
      }

      setActiveListenerId(userId);
      return reply.code(204).send();
    },
  );

  server.put<{ readonly Body: unknown; readonly Params: IdParams }>(
    "/api/users/:id",
    async (request, reply) => {
      const parsed = parseNameAndLoadConfig(request.body, reply);
      if (parsed === undefined) {
        return reply;
      }

      const { name, config } = parsed;
      const users = applyUsersMutation(
        reply,
        config,
        renameUser(config.users ?? [], request.params.id, name),
      );
      if (users === undefined) {
        return reply;
      }

      return reply.code(200).send({ id: request.params.id, name: name.trim() });
    },
  );

  server.put<{ readonly Body: unknown; readonly Params: IdParams }>(
    "/api/users/:id/listenbrainz",
    async (request, reply) => {
      const parsed = parseBodyAndLoadConfig(
        ListenBrainzBodySchema,
        request.body,
        reply,
      );
      if (parsed === undefined) {
        return reply;
      }

      const { data: credentials, config } = parsed;

      const users = applyUsersMutation(
        reply,
        config,
        setUserListenBrainzCredentials(
          config.users ?? [],
          request.params.id,
          credentials,
        ),
      );
      if (users === undefined) {
        return reply;
      }

      const updated = findUserById(users, request.params.id);
      return updated === undefined
        ? reply.code(404).send({ error: "User not found" })
        : reply.code(200).send(maskUser(updated));
    },
  );

  server.delete<{ readonly Params: IdParams }>(
    "/api/users/:id",
    async (request, reply) => {
      const config = loadConfigOrReply(reply);
      if (config === undefined) {
        return reply;
      }

      const users = applyUsersMutation(
        reply,
        config,
        removeUser(config.users ?? [], request.params.id),
      );
      if (users === undefined) {
        return reply;
      }

      if (getActiveListenerId() === request.params.id) {
        setActiveListenerId(undefined);
      }

      return reply.code(204).send();
    },
  );
};
