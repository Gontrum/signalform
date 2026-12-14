import { ok, err, type Result } from "@signalform/shared";
import type { HttpSourceError } from "../http-source.js";
import type {
  LbFeedbackScore,
  LbListenSubmission,
  ListenBrainzClient,
} from "../listenbrainz-client/index.js";
import { combineMisses, NOT_FOUND_CODE, type Miss } from "./core/results.js";
import {
  toSubmissionTrack,
  toWriteResult,
  type WriteTrack,
} from "./core/listenbrainz-write.js";
import { toUserLovedTracks, toUserRecentTracks } from "./core/user-stats.js";
import type {
  DiscoveryClient,
  DiscoveryError,
  DiscoveryMethod,
  DiscoverySource,
  ListenBrainzCredentials,
  ListenBrainzWriteMethod,
} from "./types.js";

type SourceCall = <T>(
  source: DiscoverySource,
  method: DiscoveryMethod,
  request: () => Promise<Result<T, HttpSourceError>>,
) => Promise<Result<T, Miss>>;

type UserMethods = Pick<
  DiscoveryClient,
  "getUserLovedTracks" | "getUserRecentTracks" | ListenBrainzWriteMethod
>;

type UserMethodsDeps = {
  readonly listenBrainz: ListenBrainzClient;
  readonly getCredentials: () => ListenBrainzCredentials;
  readonly call: SourceCall;
};

const missToError = (miss: Miss): DiscoveryError => combineMisses(miss, miss);

const missingToken: DiscoveryError = {
  type: "ApiError",
  code: 401,
  message: "ListenBrainz token not configured",
};

const recordingNotFound: DiscoveryError = {
  type: "NotFoundError",
  code: NOT_FOUND_CODE,
  message: "Recording not found on ListenBrainz",
};

export const createListenBrainzUserMethods = (
  deps: UserMethodsDeps,
): UserMethods => {
  const readForUser = async <Raw, Mapped>(
    method: DiscoveryMethod,
    request: (
      username: string,
    ) => Promise<Result<readonly Raw[], HttpSourceError>>,
    map: (items: readonly Raw[]) => readonly Mapped[],
  ): Promise<Result<readonly Mapped[], DiscoveryError>> => {
    const username = deps.getCredentials().username;
    if (username === undefined) {
      return ok([]);
    }
    const result = await deps.call("listenbrainz", method, () =>
      request(username),
    );
    return result.ok ? ok(map(result.value)) : err(missToError(result.error));
  };

  const withToken = async <T>(
    run: (token: string) => Promise<Result<T, DiscoveryError>>,
  ): Promise<Result<T, DiscoveryError>> => {
    const token = deps.getCredentials().token;
    return token === undefined ? err(missingToken) : run(token);
  };

  const submit = (
    listen: LbListenSubmission,
  ): Promise<Result<void, DiscoveryError>> =>
    withToken(async (token) =>
      toWriteResult(await deps.listenBrainz.submitListen(token, listen)),
    );

  const feedback = (
    params: WriteTrack,
    score: LbFeedbackScore,
  ): Promise<Result<void, DiscoveryError>> =>
    withToken(async (token) => {
      const lookup = toWriteResult(
        await deps.listenBrainz.lookupRecordingMbid(
          token,
          params.artist,
          params.track,
        ),
      );
      if (!lookup.ok) {
        return lookup;
      }
      if (lookup.value === undefined) {
        return err(recordingNotFound);
      }
      return toWriteResult(
        await deps.listenBrainz.submitRecordingFeedback(
          token,
          lookup.value,
          score,
        ),
      );
    });

  return {
    getUserLovedTracks: (_username, limit = 50) =>
      readForUser(
        "getUserLovedTracks",
        (user) => deps.listenBrainz.getUserLovedFeedback(user, limit),
        toUserLovedTracks,
      ),
    getUserRecentTracks: (_username, limit = 50) =>
      readForUser(
        "getUserRecentTracks",
        (user) => deps.listenBrainz.getUserListens(user, limit),
        toUserRecentTracks,
      ),
    scrobble: (params) =>
      submit({
        ...toSubmissionTrack(params),
        listenType: "single",
        listenedAt: params.timestamp,
      }),
    nowPlaying: (params) =>
      submit({ ...toSubmissionTrack(params), listenType: "playing_now" }),
    love: (params) => feedback(params, 1),
    unlove: (params) => feedback(params, 0),
  };
};
