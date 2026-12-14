import { ok, err, type Result } from "@signalform/shared";
import { isRecord } from "../lms-client/execute.js";
import { buildUrl, shapeError } from "../http-source.js";
import {
  finiteNumber,
  nonEmptyString,
  parseRecords,
  validMbid,
  type JsonRecord,
} from "./parse.js";
import {
  SERVICE,
  fetchBody,
  fetchOptionalBody,
  type RequestOptions,
} from "./request.js";
import type {
  LbCfRecommendation,
  LbListen,
  LbLovedRecording,
  LbUserTopArtist,
  LbUserTopRecording,
  ListenBrainzClient,
  ListenBrainzError,
} from "./types.js";

type UserMethods = Pick<
  ListenBrainzClient,
  | "getUserTopArtists"
  | "getUserTopRecordings"
  | "getUserListens"
  | "getUserLovedFeedback"
  | "getCfRecommendations"
>;

const parseTopArtist = (entry: JsonRecord): readonly LbUserTopArtist[] => {
  const name = nonEmptyString(entry["artist_name"]);
  const listenCount = finiteNumber(entry["listen_count"]);
  if (name === undefined || listenCount === undefined) {
    return [];
  }
  const mbid = validMbid(entry["artist_mbid"]);
  return [{ name, ...(mbid !== undefined ? { mbid } : {}), listenCount }];
};

const parseTopRecording = (
  entry: JsonRecord,
): readonly LbUserTopRecording[] => {
  const name = nonEmptyString(entry["track_name"]);
  const artist = nonEmptyString(entry["artist_name"]);
  const listenCount = finiteNumber(entry["listen_count"]);
  if (name === undefined || artist === undefined || listenCount === undefined) {
    return [];
  }
  const album = nonEmptyString(entry["release_name"]);
  const mbid = validMbid(entry["recording_mbid"]);
  return [
    {
      name,
      artist,
      ...(album !== undefined ? { album } : {}),
      ...(mbid !== undefined ? { mbid } : {}),
      listenCount,
    },
  ];
};

const parseTrackMetadata = (
  value: unknown,
):
  | { readonly artist: string; readonly track: string; readonly album?: string }
  | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const artist = nonEmptyString(value["artist_name"]);
  const track = nonEmptyString(value["track_name"]);
  if (artist === undefined || track === undefined) {
    return undefined;
  }
  const album = nonEmptyString(value["release_name"]);
  return { artist, track, ...(album !== undefined ? { album } : {}) };
};

const mappedRecordingMbid = (metadata: unknown): string | undefined => {
  const mapping = isRecord(metadata) ? metadata["mbid_mapping"] : undefined;
  return isRecord(mapping) ? validMbid(mapping["recording_mbid"]) : undefined;
};

const parseListen = (entry: JsonRecord): readonly LbListen[] => {
  const listenedAt = finiteNumber(entry["listened_at"]);
  const track = parseTrackMetadata(entry["track_metadata"]);
  if (listenedAt === undefined || track === undefined) {
    return [];
  }
  const recordingMbid = mappedRecordingMbid(entry["track_metadata"]);
  return [
    {
      listenedAt,
      ...track,
      ...(recordingMbid !== undefined ? { recordingMbid } : {}),
    },
  ];
};

const parseLovedRecording = (
  entry: JsonRecord,
): readonly LbLovedRecording[] => {
  const track = parseTrackMetadata(entry["track_metadata"]);
  if (track === undefined) {
    return [];
  }
  const recordingMbid = validMbid(entry["recording_mbid"]);
  const recordingMsid = nonEmptyString(entry["recording_msid"]);
  const lovedAt = finiteNumber(entry["created"]);
  return [
    {
      ...track,
      ...(recordingMbid !== undefined ? { recordingMbid } : {}),
      ...(recordingMsid !== undefined ? { recordingMsid } : {}),
      ...(lovedAt !== undefined ? { lovedAt } : {}),
    },
  ];
};

const parseCfRecommendation = (
  entry: JsonRecord,
): readonly LbCfRecommendation[] => {
  const mbid = validMbid(entry["recording_mbid"]);
  const score = finiteNumber(entry["score"]);
  return mbid !== undefined && score !== undefined ? [{ mbid, score }] : [];
};

const listAt = (body: unknown, path: readonly string[]): unknown =>
  path.reduce<unknown>(
    (current, key) => (isRecord(current) ? current[key] : undefined),
    body,
  );

const toList = <T>(
  body: unknown,
  path: readonly string[],
  parseEntry: (entry: JsonRecord) => readonly T[],
): Result<readonly T[], ListenBrainzError> => {
  const list = listAt(body, path);
  if (!Array.isArray(list)) {
    return err(shapeError(SERVICE));
  }
  const entries: readonly unknown[] = list;
  return ok(parseRecords(entries, parseEntry));
};

const invalidUser = (): ListenBrainzError => ({
  type: "NotFoundError",
  message: "Invalid ListenBrainz user",
});

const userPath = (user: string): string | undefined => {
  const trimmed = user.trim();
  return trimmed === "" ? undefined : encodeURIComponent(trimmed);
};

export const createUserMethods = (
  baseUrl: string,
  requestOptions: () => RequestOptions,
): UserMethods => {
  const fetchList = async <T>(
    user: string,
    buildRequestUrl: (encodedUser: string) => string,
    path: readonly string[],
    parseEntry: (entry: JsonRecord) => readonly T[],
    allowNoContent: boolean,
  ): Promise<Result<readonly T[], ListenBrainzError>> => {
    const encodedUser = userPath(user);
    if (encodedUser === undefined) {
      return err(invalidUser());
    }
    const url = buildRequestUrl(encodedUser);
    const bodyResult = allowNoContent
      ? await fetchOptionalBody(url, requestOptions())
      : await fetchBody(url, requestOptions());
    if (!bodyResult.ok) {
      return bodyResult;
    }
    if (bodyResult.value === undefined) {
      return ok([]);
    }
    return toList(bodyResult.value, path, parseEntry);
  };

  return {
    getUserTopArtists: (user, range, count) =>
      fetchList(
        user,
        (encoded) =>
          buildUrl(baseUrl, `/stats/user/${encoded}/artists`, {
            range,
            count,
          }),
        ["payload", "artists"],
        parseTopArtist,
        true,
      ),
    getUserTopRecordings: (user, range, count) =>
      fetchList(
        user,
        (encoded) =>
          buildUrl(baseUrl, `/stats/user/${encoded}/recordings`, {
            range,
            count,
          }),
        ["payload", "recordings"],
        parseTopRecording,
        true,
      ),
    getUserListens: (user, count, maxTs) =>
      fetchList(
        user,
        (encoded) =>
          buildUrl(baseUrl, `/user/${encoded}/listens`, {
            count,
            ...(maxTs !== undefined ? { max_ts: maxTs } : {}),
          }),
        ["payload", "listens"],
        parseListen,
        false,
      ),
    getUserLovedFeedback: (user, count) =>
      fetchList(
        user,
        (encoded) =>
          buildUrl(baseUrl, `/feedback/user/${encoded}/get-feedback`, {
            score: 1,
            count,
            metadata: "true",
          }),
        ["feedback"],
        parseLovedRecording,
        false,
      ),
    getCfRecommendations: (user, count) =>
      fetchList(
        user,
        (encoded) =>
          buildUrl(baseUrl, `/cf/recommendation/user/${encoded}/recording`, {
            count,
          }),
        ["payload", "mbids"],
        parseCfRecommendation,
        true,
      ),
  };
};
