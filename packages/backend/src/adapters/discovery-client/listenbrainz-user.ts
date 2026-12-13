import { ok, err, type Result } from "@signalform/shared";
import type { HttpSourceError } from "../http-source.js";
import type { LastFmError } from "../lastfm-client/index.js";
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
import {
  periodToLbRange,
  toRecommendedTracks,
  toUserLovedTracks,
  toUserRecentTracks,
  toUserTopArtists,
  toUserTopTracks,
} from "./core/user-stats.js";
import type {
  DiscoveryClient,
  DiscoveryMethod,
  DiscoverySource,
  ListenBrainzCredentials,
  ListenBrainzWriteMethod,
} from "./types.js";

const DEFAULT_LIMIT = 50;
const RECOMMENDATION_OVERFETCH = 2;

type SourceCall = <T>(
  source: DiscoverySource,
  method: DiscoveryMethod,
  request: () => Promise<Result<T, HttpSourceError>>,
) => Promise<Result<T, Miss>>;

type UserMethods = Pick<
  DiscoveryClient,
  | "getUserTopArtists"
  | "getUserTopTracks"
  | "getUserLovedTracks"
  | "getUserRecentTracks"
  | "getRecommendedTracks"
  | "getUserNeighbours"
  | ListenBrainzWriteMethod
>;

type UserMethodsDeps = {
  readonly listenBrainz: ListenBrainzClient;
  readonly getCredentials: () => ListenBrainzCredentials;
  readonly call: SourceCall;
};

const missToError = (miss: Miss): LastFmError => combineMisses(miss, miss);

const missingToken: LastFmError = {
  type: "ApiError",
  code: 401,
  message: "ListenBrainz token not configured",
};

const recordingNotFound: LastFmError = {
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
  ): Promise<Result<readonly Mapped[], LastFmError>> => {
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
    run: (token: string) => Promise<Result<T, LastFmError>>,
  ): Promise<Result<T, LastFmError>> => {
    const token = deps.getCredentials().token;
    return token === undefined ? err(missingToken) : run(token);
  };

  const submit = (
    listen: LbListenSubmission,
  ): Promise<Result<void, LastFmError>> =>
    withToken(async (token) =>
      toWriteResult(await deps.listenBrainz.submitListen(token, listen)),
    );

  const feedback = (
    params: WriteTrack,
    score: LbFeedbackScore,
  ): Promise<Result<void, LastFmError>> =>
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

  const getRecommendedTracks: UserMethods["getRecommendedTracks"] = async (
    _sessionKey,
    _sharedSecret,
    limit = DEFAULT_LIMIT,
  ) => {
    const method = "getRecommendedTracks";
    const username = deps.getCredentials().username;
    if (username === undefined) {
      return ok([]);
    }
    const recs = await deps.call("listenbrainz", method, () =>
      deps.listenBrainz.getCfRecommendations(
        username,
        limit * RECOMMENDATION_OVERFETCH,
      ),
    );
    if (!recs.ok) {
      return err(missToError(recs.error));
    }
    if (recs.value.length === 0) {
      return ok([]);
    }
    const metadata = await deps.call("listenbrainz", method, () =>
      deps.listenBrainz.getRecordingMetadata(recs.value.map((r) => r.mbid)),
    );
    if (!metadata.ok) {
      return err(missToError(metadata.error));
    }
    return ok(toRecommendedTracks(recs.value, metadata.value, limit));
  };

  return {
    getUserTopArtists: (_username, period, limit = DEFAULT_LIMIT) =>
      readForUser(
        "getUserTopArtists",
        (user) =>
          deps.listenBrainz.getUserTopArtists(
            user,
            periodToLbRange(period),
            limit,
          ),
        toUserTopArtists,
      ),
    getUserTopTracks: (_username, period, limit = DEFAULT_LIMIT) =>
      readForUser(
        "getUserTopTracks",
        (user) =>
          deps.listenBrainz.getUserTopRecordings(
            user,
            periodToLbRange(period),
            limit,
          ),
        toUserTopTracks,
      ),
    getUserLovedTracks: (_username, limit = DEFAULT_LIMIT) =>
      readForUser(
        "getUserLovedTracks",
        (user) => deps.listenBrainz.getUserLovedFeedback(user, limit),
        toUserLovedTracks,
      ),
    getUserRecentTracks: (_username, limit = DEFAULT_LIMIT) =>
      readForUser(
        "getUserRecentTracks",
        (user) => deps.listenBrainz.getUserListens(user, limit),
        toUserRecentTracks,
      ),
    getRecommendedTracks,
    getUserNeighbours: () => Promise.resolve(ok([])),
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
