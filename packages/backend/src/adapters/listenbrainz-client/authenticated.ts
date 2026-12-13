import { ok, err, type Result } from "@signalform/shared";
import { isRecord } from "../lms-client/execute.js";
import { buildUrl, shapeError } from "../http-source.js";
import { UUID_PATTERN, validMbid } from "./parse.js";
import { SERVICE, fetchBody, postJson } from "./request.js";
import type {
  LbListenSubmission,
  ListenBrainzClient,
  ListenBrainzError,
} from "./types.js";

type AuthenticatedMethods = Pick<
  ListenBrainzClient,
  "lookupRecordingMbid" | "submitListen" | "submitRecordingFeedback"
>;

const CLIENT_NAME = "Signalform";
const REDACTED = "[redacted]";

const missingToken = (): ListenBrainzError => ({
  type: "ApiError",
  code: 401,
  message: `${SERVICE} token missing`,
});

const invalidMbid = (): ListenBrainzError => ({
  type: "NotFoundError",
  message: "Invalid recording MBID",
});

const redactError = (
  error: ListenBrainzError,
  token: string,
): ListenBrainzError => ({
  ...error,
  message: error.message.replaceAll(token, REDACTED),
});

const redact = <T>(
  result: Result<T, ListenBrainzError>,
  token: string,
): Result<T, ListenBrainzError> =>
  result.ok ? result : err(redactError(result.error, token));

const authHeaders = (token: string): Readonly<Record<string, string>> => ({
  Authorization: `Token ${token}`,
});

const toSubmissionBody = (listen: LbListenSubmission): unknown => ({
  listen_type: listen.listenType,
  payload: [
    {
      ...(listen.listenType === "single"
        ? { listened_at: listen.listenedAt }
        : {}),
      track_metadata: {
        artist_name: listen.artist,
        track_name: listen.track,
        ...(listen.album !== undefined ? { release_name: listen.album } : {}),
        additional_info: {
          ...(listen.durationMs !== undefined
            ? { duration_ms: listen.durationMs }
            : {}),
          submission_client: CLIENT_NAME,
          media_player: CLIENT_NAME,
        },
      },
    },
  ],
});

const expectStatusOk = (body: unknown): Result<void, ListenBrainzError> =>
  isRecord(body) && body["status"] === "ok"
    ? ok(undefined)
    : err(shapeError(SERVICE));

const parseLookup = (
  body: unknown,
): Result<string | undefined, ListenBrainzError> =>
  isRecord(body)
    ? ok(validMbid(body["recording_mbid"]))
    : err(shapeError(SERVICE));

export const createAuthenticatedMethods = (
  baseUrl: string,
  timeout: number,
): AuthenticatedMethods => {
  const withToken = async <T>(
    token: string,
    run: (
      headers: Readonly<Record<string, string>>,
    ) => Promise<Result<T, ListenBrainzError>>,
  ): Promise<Result<T, ListenBrainzError>> => {
    const trimmed = token.trim();
    if (trimmed === "") {
      return err(missingToken());
    }
    const result = await run(authHeaders(trimmed));
    return redact(result, trimmed);
  };

  const post = async (
    path: string,
    body: unknown,
    headers: Readonly<Record<string, string>>,
  ): Promise<Result<void, ListenBrainzError>> => {
    const result = await postJson(buildUrl(baseUrl, path, {}), body, {
      timeout,
      headers,
    });
    if (!result.ok) {
      return result;
    }
    return expectStatusOk(result.value);
  };

  return {
    lookupRecordingMbid: (
      token,
      artist,
      track,
    ): Promise<Result<string | undefined, ListenBrainzError>> => {
      const artistName = artist.trim();
      const recordingName = track.trim();
      if (artistName === "" || recordingName === "") {
        return Promise.resolve(ok(undefined));
      }
      return withToken(token, async (headers) => {
        const result = await fetchBody(
          buildUrl(baseUrl, "/metadata/lookup/", {
            artist_name: artistName,
            recording_name: recordingName,
          }),
          { timeout, headers },
        );
        if (!result.ok) {
          return result;
        }
        return parseLookup(result.value);
      });
    },
    submitListen: (token, listen) =>
      withToken(token, (headers) =>
        post("/submit-listens", toSubmissionBody(listen), headers),
      ),
    submitRecordingFeedback: (token, recordingMbid, score) =>
      UUID_PATTERN.test(recordingMbid)
        ? withToken(token, (headers) =>
            post(
              "/feedback/recording-feedback",
              { recording_mbid: recordingMbid.toLowerCase(), score },
              headers,
            ),
          )
        : Promise.resolve(err(invalidMbid())),
  };
};
