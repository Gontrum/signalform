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
import { createThrottle } from "../throttle.js";
import type {
  MusicBrainzArtist,
  MusicBrainzClient,
  MusicBrainzConfig,
  MusicBrainzError,
  MusicBrainzRecording,
} from "./types.js";

const DEFAULT_BASE_URL = "https://musicbrainz.org/ws/2";
const SERVICE = "MusicBrainz";
// MusicBrainz blocks anonymous clients; the UA must identify the application.
const USER_AGENT = "Signalform ( https://github.com/Gontrum/signalform )";
// Hard limit is 1 request per second per client.
const MIN_INTERVAL_MS = 1100;
const DEFAULT_LIMIT = 5;
const LUCENE_SPECIAL = /[+\-&|!(){}[\]^"~*?:\\/]/g;

type JsonRecord = Readonly<Record<string, unknown>>;

export const escapeLucene = (value: string): string =>
  value.replace(LUCENE_SPECIAL, (char) => `\\${char}`);

const quoted = (field: string, value: string): string =>
  `${field}:"${escapeLucene(value.trim())}"`;

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

// Older MusicBrainz responses serialise score as a numeric string.
const parseScore = (value: unknown): number | undefined => {
  const score = typeof value === "string" ? Number(value) : value;
  return typeof score === "number" && Number.isFinite(score)
    ? score
    : undefined;
};

const parseArtist = (entry: JsonRecord): readonly MusicBrainzArtist[] => {
  const mbid = nonEmptyString(entry["id"]);
  const name = nonEmptyString(entry["name"]);
  const score = parseScore(entry["score"]);
  if (mbid === undefined || name === undefined || score === undefined) {
    return [];
  }
  return [{ mbid, name, score }];
};

const firstCreditName = (value: unknown): string | undefined => {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const first: unknown = value[0];
  return isRecord(first) ? nonEmptyString(first["name"]) : undefined;
};

const parseRecording = (entry: JsonRecord): readonly MusicBrainzRecording[] => {
  const mbid = nonEmptyString(entry["id"]);
  const title = nonEmptyString(entry["title"]);
  const artist = firstCreditName(entry["artist-credit"]);
  const score = parseScore(entry["score"]);
  if (
    mbid === undefined ||
    title === undefined ||
    artist === undefined ||
    score === undefined
  ) {
    return [];
  }
  const length = entry["length"];
  const lengthMs =
    typeof length === "number" && Number.isFinite(length) ? length : undefined;
  return [
    {
      mbid,
      title,
      artist,
      score,
      ...(lengthMs !== undefined ? { lengthMs } : {}),
    },
  ];
};

const toStatusError = (status: number): MusicBrainzError =>
  status === 503
    ? { type: "RateLimitError", message: "MusicBrainz server is busy" }
    : statusError(SERVICE, status);

export const createMusicBrainzClient = (
  config: MusicBrainzConfig,
): MusicBrainzClient => {
  const baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
  const throttle = createThrottle(MIN_INTERVAL_MS);

  const search = async <T>(
    entity: "artist" | "recording",
    listKey: "artists" | "recordings",
    query: string,
    limit: number,
    parseEntry: (entry: JsonRecord) => readonly T[],
  ): Promise<Result<readonly T[], MusicBrainzError>> => {
    const url = buildUrl(baseUrl, `/${entity}`, {
      query,
      limit,
      fmt: "json",
    });
    const request = (): Promise<Result<Response, MusicBrainzError>> =>
      throttle(() =>
        fetchResponse(url, {
          service: SERVICE,
          timeout: config.timeout,
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        }),
      );
    const firstResult = await request();
    // MusicBrainz sheds load with 503 well below the documented rate limit.
    const responseResult =
      firstResult.ok && firstResult.value.status === 503
        ? await request()
        : firstResult;
    if (!responseResult.ok) {
      return responseResult;
    }
    const response = responseResult.value;
    if (!isOkStatus(response.status)) {
      return err(toStatusError(response.status));
    }
    const jsonResult = await readJson(response);
    if (!jsonResult.ok) {
      return jsonResult;
    }
    const body = jsonResult.value;
    if (!isRecord(body) || !Array.isArray(body[listKey])) {
      return err(shapeError(SERVICE));
    }
    const list: readonly unknown[] = body[listKey];
    return ok(
      list.flatMap((entry) => (isRecord(entry) ? parseEntry(entry) : [])),
    );
  };

  return {
    searchArtist: (name, limit = DEFAULT_LIMIT) =>
      name.trim() === ""
        ? Promise.resolve(ok([]))
        : search(
            "artist",
            "artists",
            quoted("artist", name),
            limit,
            parseArtist,
          ),
    searchRecording: (artist, track, limit = DEFAULT_LIMIT) =>
      artist.trim() === "" || track.trim() === ""
        ? Promise.resolve(ok([]))
        : search(
            "recording",
            "recordings",
            `${quoted("recording", track)} AND ${quoted("artist", artist)}`,
            limit,
            parseRecording,
          ),
  };
};
