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
    username: string,
    method: DiscoveryMethod,
    request: (
      username: string,
    ) => Promise<Result<readonly Raw[], HttpSourceError>>,
    map: (items: readonly Raw[]) => readonly Mapped[],
  ): Promise<Result<readonly Mapped[], DiscoveryError>> => {
    if (username.trim() === "") {
      return ok([]);
    }
    const result = await deps.call("listenbrainz", method, () =>
      request(username),
    );
    return result.ok ? ok(map(result.value)) : err(missToError(result.error));
  };

  const withToken = async <T>(
    token: string,
    run: (token: string) => Promise<Result<T, DiscoveryError>>,
  ): Promise<Result<T, DiscoveryError>> =>
    token.trim() === "" ? err(missingToken) : run(token);

  const submit = (
    token: string,
    listen: LbListenSubmission,
  ): Promise<Result<void, DiscoveryError>> =>
    withToken(token, async (validToken) =>
      toWriteResult(await deps.listenBrainz.submitListen(validToken, listen)),
    );

  const feedback = (
    token: string,
    params: WriteTrack,
    score: LbFeedbackScore,
  ): Promise<Result<void, DiscoveryError>> =>
    withToken(token, async (validToken) => {
      const lookup = toWriteResult(
        await deps.listenBrainz.lookupRecordingMbid(
          validToken,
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
          validToken,
          lookup.value,
          score,
        ),
      );
    });

  return {
    getUserLovedTracks: (username, limit = 50) =>
      readForUser(
        username,
        "getUserLovedTracks",
        (user) => deps.listenBrainz.getUserLovedFeedback(user, limit),
        toUserLovedTracks,
      ),
    getUserRecentTracks: (username, limit = 50) =>
      readForUser(
        username,
        "getUserRecentTracks",
        (user) => deps.listenBrainz.getUserListens(user, limit),
        toUserRecentTracks,
      ),
    scrobble: (token, params) =>
      submit(token, {
        ...toSubmissionTrack(params),
        listenType: "single",
        listenedAt: params.timestamp,
      }),
    nowPlaying: (token, params) =>
      submit(token, {
        ...toSubmissionTrack(params),
        listenType: "playing_now",
      }),
    love: (token, params) => feedback(token, params, 1),
    unlove: (token, params) => feedback(token, params, 0),
  };
};
