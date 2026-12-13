import { ok, err, type Result } from "@signalform/shared";
import { isRecord } from "../lms-client/execute.js";
import {
  buildUrl,
  fetchResponse,
  isOkStatus,
  readJson,
  shapeError,
  statusError,
} from "../http-source.js";
import {
  SIMILAR_ARTISTS_ALGORITHM,
  SIMILAR_RECORDINGS_ALGORITHM,
} from "./algorithms.js";
import type {
  LbRecordingMetadata,
  LbSimilarArtist,
  LbSimilarRecording,
  LbTopRecording,
  LbTopReleaseGroup,
  ListenBrainzClient,
  ListenBrainzConfig,
  ListenBrainzError,
} from "./types.js";

const DEFAULT_BASE_URL = "https://api.listenbrainz.org/1";
const DEFAULT_LABS_BASE_URL = "https://labs.api.listenbrainz.org";
const SERVICE = "ListenBrainz";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TAG_LENGTH = 100;
const METADATA_BATCH_SIZE = 50;

type JsonRecord = Readonly<Record<string, unknown>>;

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const finiteNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const nestedName = (value: unknown): string | undefined =>
  isRecord(value) ? nonEmptyString(value["name"]) : undefined;

const parseSimilarArtist = (entry: JsonRecord): readonly LbSimilarArtist[] => {
  const mbid = nonEmptyString(entry["artist_mbid"]);
  const name = nonEmptyString(entry["name"]);
  const score = finiteNumber(entry["score"]);
  if (mbid === undefined || name === undefined || score === undefined) {
    return [];
  }
  return [{ mbid, name, score }];
};

const parseSimilarRecording = (
  entry: JsonRecord,
): readonly LbSimilarRecording[] => {
  const mbid = nonEmptyString(entry["recording_mbid"]);
  const name = nonEmptyString(entry["recording_name"]);
  const artist = nonEmptyString(entry["artist_credit_name"]);
  const score = finiteNumber(entry["score"]);
  if (
    mbid === undefined ||
    name === undefined ||
    artist === undefined ||
    score === undefined
  ) {
    return [];
  }
  return [{ mbid, name, artist, score }];
};

const parseTopRecording = (entry: JsonRecord): readonly LbTopRecording[] => {
  const mbid = nonEmptyString(entry["recording_mbid"]);
  const name = nonEmptyString(entry["recording_name"]);
  const artist = nonEmptyString(entry["artist_name"]);
  const listenCount = finiteNumber(entry["total_listen_count"]);
  const userCount = finiteNumber(entry["total_user_count"]);
  if (
    mbid === undefined ||
    name === undefined ||
    artist === undefined ||
    listenCount === undefined ||
    userCount === undefined
  ) {
    return [];
  }
  const lengthMs = finiteNumber(entry["length"]);
  return [
    {
      mbid,
      name,
      artist,
      listenCount,
      userCount,
      ...(lengthMs !== undefined ? { lengthMs } : {}),
    },
  ];
};

const parseTopReleaseGroup = (
  entry: JsonRecord,
): readonly LbTopReleaseGroup[] => {
  const mbid = nonEmptyString(entry["release_group_mbid"]);
  const name = nestedName(entry["release_group"]);
  const artist =
    nestedName(entry["artist"]) ?? nonEmptyString(entry["artist_name"]);
  const listenCount = finiteNumber(entry["total_listen_count"]);
  if (
    mbid === undefined ||
    name === undefined ||
    artist === undefined ||
    listenCount === undefined
  ) {
    return [];
  }
  return [{ mbid, name, artist, listenCount }];
};

const parseTagRadioRecording = (entry: JsonRecord): readonly string[] => {
  const mbid = nonEmptyString(entry["recording_mbid"]);
  return mbid !== undefined && UUID_PATTERN.test(mbid)
    ? [mbid.toLowerCase()]
    : [];
};

const parseRecordingMetadata = (
  value: unknown,
): LbRecordingMetadata | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const recording = value["recording"];
  const name = nestedName(recording);
  const artist = nestedName(value["artist"]);
  if (name === undefined || artist === undefined) {
    return undefined;
  }
  const lengthMs = isRecord(recording)
    ? finiteNumber(recording["length"])
    : undefined;
  return { name, artist, ...(lengthMs !== undefined ? { lengthMs } : {}) };
};

const parseMetadataEntries = (
  body: JsonRecord,
): readonly (readonly [string, LbRecordingMetadata])[] =>
  Object.entries(body).flatMap(([mbid, value]) => {
    const metadata = parseRecordingMetadata(value);
    return UUID_PATTERN.test(mbid) && metadata !== undefined
      ? [[mbid.toLowerCase(), metadata] as const]
      : [];
  });

const toBatches = (
  items: readonly string[],
  size: number,
): readonly (readonly string[])[] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

const invalidTag = (): ListenBrainzError => ({
  type: "NotFoundError",
  message: "Invalid tag",
});

const invalidMbid = (mbid: string): ListenBrainzError => ({
  type: "NotFoundError",
  message: `Invalid MBID: ${mbid.slice(0, 64)}`,
});

export const createListenBrainzClient = (
  config: ListenBrainzConfig,
): ListenBrainzClient => {
  const baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
  const labsBaseUrl = config.labsBaseUrl ?? DEFAULT_LABS_BASE_URL;

  const fetchBody = async (
    url: string,
  ): Promise<Result<unknown, ListenBrainzError>> => {
    const responseResult = await fetchResponse(url, {
      service: SERVICE,
      timeout: config.timeout,
    });
    if (!responseResult.ok) {
      return responseResult;
    }
    const response = responseResult.value;
    // Labs answers errors with an HTML page — never parse non-2xx bodies.
    if (!isOkStatus(response.status)) {
      return err(statusError(SERVICE, response.status));
    }
    return readJson(response);
  };

  const fetchArray = async <T>(
    url: string,
    parseEntry: (entry: JsonRecord) => readonly T[],
  ): Promise<Result<readonly T[], ListenBrainzError>> => {
    const bodyResult = await fetchBody(url);
    if (!bodyResult.ok) {
      return bodyResult;
    }
    const body = bodyResult.value;
    if (!Array.isArray(body)) {
      return err(shapeError(SERVICE));
    }
    const list: readonly unknown[] = body;
    return ok(
      list.flatMap((entry) => (isRecord(entry) ? parseEntry(entry) : [])),
    );
  };

  const withMbid = <T>(
    mbid: string,
    buildRequestUrl: (validMbid: string) => string,
    parseEntry: (entry: JsonRecord) => readonly T[],
  ): Promise<Result<readonly T[], ListenBrainzError>> =>
    UUID_PATTERN.test(mbid)
      ? fetchArray(buildRequestUrl(mbid.toLowerCase()), parseEntry)
      : Promise.resolve(err(invalidMbid(mbid)));

  const fetchMetadataBatch = async (
    mbids: readonly string[],
  ): Promise<
    Result<
      readonly (readonly [string, LbRecordingMetadata])[],
      ListenBrainzError
    >
  > => {
    const bodyResult = await fetchBody(
      buildUrl(baseUrl, "/metadata/recording/", {
        recording_mbids: mbids.join(","),
        inc: "artist",
      }),
    );
    if (!bodyResult.ok) {
      return bodyResult;
    }
    const body = bodyResult.value;
    if (!isRecord(body)) {
      return err(shapeError(SERVICE));
    }
    return ok(parseMetadataEntries(body));
  };

  const fetchMetadataBatches = async (
    batches: readonly (readonly string[])[],
    collected: readonly (readonly [string, LbRecordingMetadata])[],
  ): Promise<
    Result<ReadonlyMap<string, LbRecordingMetadata>, ListenBrainzError>
  > => {
    const [batch, ...rest] = batches;
    if (batch === undefined) {
      return ok(new Map(collected));
    }
    const batchResult = await fetchMetadataBatch(batch);
    if (!batchResult.ok) {
      return batchResult;
    }
    return fetchMetadataBatches(rest, [...collected, ...batchResult.value]);
  };

  return {
    getSimilarArtists: (artistMbid) =>
      withMbid(
        artistMbid,
        (mbid) =>
          buildUrl(labsBaseUrl, "/similar-artists/json", {
            artist_mbids: mbid,
            algorithm: SIMILAR_ARTISTS_ALGORITHM,
          }),
        parseSimilarArtist,
      ),
    getSimilarRecordings: (recordingMbid) =>
      withMbid(
        recordingMbid,
        (mbid) =>
          buildUrl(labsBaseUrl, "/similar-recordings/json", {
            recording_mbids: mbid,
            algorithm: SIMILAR_RECORDINGS_ALGORITHM,
          }),
        parseSimilarRecording,
      ),
    getTopRecordingsForArtist: (artistMbid) =>
      withMbid(
        artistMbid,
        (mbid) =>
          buildUrl(
            baseUrl,
            `/popularity/top-recordings-for-artist/${mbid}`,
            {},
          ),
        parseTopRecording,
      ),
    getTopReleaseGroupsForArtist: (artistMbid) =>
      withMbid(
        artistMbid,
        (mbid) =>
          buildUrl(
            baseUrl,
            `/popularity/top-release-groups-for-artist/${mbid}`,
            {},
          ),
        parseTopReleaseGroup,
      ),
    getTagRadioRecordings: (
      tag,
      count,
    ): Promise<Result<readonly string[], ListenBrainzError>> => {
      const trimmed = tag.trim();
      return trimmed === "" || trimmed.length > MAX_TAG_LENGTH
        ? Promise.resolve(err(invalidTag()))
        : fetchArray(
            buildUrl(baseUrl, "/lb-radio/tags", {
              tag: trimmed,
              operator: "OR",
              pop_begin: 0,
              pop_end: 100,
              count,
            }),
            parseTagRadioRecording,
          );
    },
    getRecordingMetadata: (
      mbids,
    ): Promise<
      Result<ReadonlyMap<string, LbRecordingMetadata>, ListenBrainzError>
    > => {
      const valid = [
        ...new Set(
          mbids
            .filter((mbid) => UUID_PATTERN.test(mbid))
            .map((mbid) => mbid.toLowerCase()),
        ),
      ];
      return fetchMetadataBatches(toBatches(valid, METADATA_BATCH_SIZE), []);
    },
  };
};
