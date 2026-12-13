import { ok, err, type Result } from "@signalform/shared";
import { isRecord } from "../lms-client/execute.js";
import {
  buildUrl,
  fetchResponse,
  isOkStatus,
  readJson,
  readText,
  shapeError,
  statusError,
} from "../http-source.js";
import { createThrottle } from "../throttle.js";
import type {
  MusicBrainzArtist,
  MusicBrainzClient,
  MusicBrainzConfig,
  MusicBrainzEntityDetails,
  MusicBrainzError,
  MusicBrainzGenre,
  MusicBrainzRecording,
  MusicBrainzReleaseGroup,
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

const parseReleaseGroup = (
  entry: JsonRecord,
): readonly MusicBrainzReleaseGroup[] => {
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
  return [{ mbid, title, artist, score }];
};

const WIKIDATA_URL = /^https?:\/\/(?:www\.)?wikidata\.org\/wiki\/(Q\d+)$/;

const wikidataIdOf = (relation: unknown): readonly string[] => {
  if (!isRecord(relation) || relation["type"] !== "wikidata") {
    return [];
  }
  const url = relation["url"];
  const resource = isRecord(url) ? url["resource"] : undefined;
  const match =
    typeof resource === "string" ? WIKIDATA_URL.exec(resource) : null;
  return match?.[1] !== undefined ? [match[1]] : [];
};

const findWikidataId = (relations: unknown): string | undefined =>
  Array.isArray(relations) ? relations.flatMap(wikidataIdOf)[0] : undefined;

const parseGenre = (entry: unknown): readonly MusicBrainzGenre[] => {
  if (!isRecord(entry)) {
    return [];
  }
  const name = nonEmptyString(entry["name"]);
  const count = entry["count"];
  return name !== undefined &&
    typeof count === "number" &&
    Number.isFinite(count)
    ? [{ name, count }]
    : [];
};

const parseGenres = (value: unknown): readonly MusicBrainzGenre[] =>
  Array.isArray(value) ? value.flatMap(parseGenre) : [];

const parseDetails =
  (nameKey: "name" | "title") =>
  (body: JsonRecord): MusicBrainzEntityDetails | undefined => {
    const mbid = nonEmptyString(body["id"]);
    const name = nonEmptyString(body[nameKey]);
    if (mbid === undefined || name === undefined) {
      return undefined;
    }
    const wikidataId = findWikidataId(body["relations"]);
    return {
      mbid,
      name,
      ...(wikidataId !== undefined ? { wikidataId } : {}),
      genres: parseGenres(body["genres"]),
    };
  };

const parseArtistDetails = parseDetails("name");
const parseReleaseGroupDetails = parseDetails("title");

// A text endpoint that answers with markup or JSON has failed upstream.
const looksStructured = (text: string): boolean => /^\s*[<{[]/.test(text);

const parseGenreNames = (text: string): readonly string[] => [
  ...new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== ""),
  ),
];

const toStatusError = (status: number): MusicBrainzError =>
  status === 503
    ? { type: "RateLimitError", message: "MusicBrainz server is busy" }
    : statusError(SERVICE, status);

export const createMusicBrainzClient = (
  config: MusicBrainzConfig,
): MusicBrainzClient => {
  const baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
  const throttle = createThrottle(MIN_INTERVAL_MS);

  const fetchOk = async (
    url: string,
    accept: string,
  ): Promise<Result<Response, MusicBrainzError>> => {
    const request = (): Promise<Result<Response, MusicBrainzError>> =>
      throttle(() =>
        fetchResponse(url, {
          service: SERVICE,
          timeout: config.timeout,
          headers: { "User-Agent": USER_AGENT, Accept: accept },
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
    return ok(response);
  };

  const search = async <T>(
    entity: "artist" | "recording" | "release-group",
    listKey: "artists" | "recordings" | "release-groups",
    query: string,
    limit: number,
    parseEntry: (entry: JsonRecord) => readonly T[],
  ): Promise<Result<readonly T[], MusicBrainzError>> => {
    const responseResult = await fetchOk(
      buildUrl(baseUrl, `/${entity}`, { query, limit, fmt: "json" }),
      "application/json",
    );
    if (!responseResult.ok) {
      return responseResult;
    }
    const jsonResult = await readJson(responseResult.value);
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

  const lookup = async (
    entity: "artist" | "release-group",
    mbid: string,
    parse: (body: JsonRecord) => MusicBrainzEntityDetails | undefined,
  ): Promise<Result<MusicBrainzEntityDetails, MusicBrainzError>> => {
    const responseResult = await fetchOk(
      buildUrl(baseUrl, `/${entity}/${encodeURIComponent(mbid)}`, {
        inc: "url-rels+genres",
        fmt: "json",
      }),
      "application/json",
    );
    if (!responseResult.ok) {
      return responseResult.error.type === "ApiError" &&
        responseResult.error.code === 404
        ? err({
            type: "NotFoundError",
            message: `MusicBrainz ${entity} ${mbid} not found`,
          })
        : responseResult;
    }
    const jsonResult = await readJson(responseResult.value);
    if (!jsonResult.ok) {
      return jsonResult;
    }
    const details = isRecord(jsonResult.value)
      ? parse(jsonResult.value)
      : undefined;
    return details !== undefined ? ok(details) : err(shapeError(SERVICE));
  };

  const getGenreNames = async (): Promise<
    Result<readonly string[], MusicBrainzError>
  > => {
    const responseResult = await fetchOk(
      buildUrl(baseUrl, "/genre/all", { fmt: "txt" }),
      "text/plain",
    );
    if (!responseResult.ok) {
      return responseResult;
    }
    const textResult = await readText(responseResult.value);
    if (!textResult.ok) {
      return textResult;
    }
    if (looksStructured(textResult.value)) {
      return err(shapeError(SERVICE));
    }
    const names = parseGenreNames(textResult.value);
    return names.length > 0 ? ok(names) : err(shapeError(SERVICE));
  };

  return {
    getGenreNames,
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
    searchReleaseGroup: (artist, album, limit = DEFAULT_LIMIT) =>
      artist.trim() === "" || album.trim() === ""
        ? Promise.resolve(ok([]))
        : search(
            "release-group",
            "release-groups",
            `${quoted("releasegroup", album)} AND ${quoted("artist", artist)}`,
            limit,
            parseReleaseGroup,
          ),
    getArtistDetails: (mbid) => lookup("artist", mbid, parseArtistDetails),
    getReleaseGroupDetails: (mbid) =>
      lookup("release-group", mbid, parseReleaseGroupDetails),
  };
};
