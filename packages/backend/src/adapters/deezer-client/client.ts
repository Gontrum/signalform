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
  DeezerAlbum,
  DeezerArtist,
  DeezerClient,
  DeezerConfig,
  DeezerError,
  DeezerPlaylist,
  DeezerTrack,
} from "./types.js";

const DEFAULT_BASE_URL = "https://api.deezer.com";
const SERVICE = "Deezer";
// Unofficial limit is ~50 requests per 5 s.
const MIN_INTERVAL_MS = 100;
const NO_DATA_CODE = 800;
const QUOTA_EXCEEDED_CODE = 4;
const MAX_QUERY_LENGTH = 100;

type JsonRecord = Readonly<Record<string, unknown>>;

const toBodyError = (value: unknown): DeezerError | undefined => {
  if (!isRecord(value) || !isRecord(value["error"])) {
    return undefined;
  }
  const error = value["error"];
  const code = typeof error["code"] === "number" ? error["code"] : 0;
  const message =
    typeof error["message"] === "string"
      ? error["message"]
      : "Unknown Deezer error";
  if (code === NO_DATA_CODE) {
    return { type: "NotFoundError", message };
  }
  if (code === QUOTA_EXCEEDED_CODE) {
    return { type: "RateLimitError", message };
  }
  return { type: "ApiError", code, message };
};

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const finiteNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const parseArtist = (entry: JsonRecord): readonly DeezerArtist[] => {
  const id = finiteNumber(entry["id"]);
  const name = nonEmptyString(entry["name"]);
  if (id === undefined || name === undefined) {
    return [];
  }
  const link =
    nonEmptyString(entry["link"]) ?? `https://www.deezer.com/artist/${id}`;
  return [{ id, name, link }];
};

const parseTrack = (entry: JsonRecord): readonly DeezerTrack[] => {
  const id = finiteNumber(entry["id"]);
  const title = nonEmptyString(entry["title"]);
  const artist = entry["artist"];
  const artistName = isRecord(artist)
    ? nonEmptyString(artist["name"])
    : undefined;
  const durationSec = finiteNumber(entry["duration"]);
  const rank = finiteNumber(entry["rank"]);
  if (
    id === undefined ||
    title === undefined ||
    artistName === undefined ||
    durationSec === undefined ||
    rank === undefined
  ) {
    return [];
  }
  const link =
    nonEmptyString(entry["link"]) ?? `https://www.deezer.com/track/${id}`;
  return [{ id, title, artistName, durationSec, rank, link }];
};

const parseAlbum = (entry: JsonRecord): readonly DeezerAlbum[] => {
  const id = finiteNumber(entry["id"]);
  const title = nonEmptyString(entry["title"]);
  const fans = finiteNumber(entry["fans"]);
  const recordType = nonEmptyString(entry["record_type"]);
  if (
    id === undefined ||
    title === undefined ||
    fans === undefined ||
    recordType === undefined
  ) {
    return [];
  }
  const link =
    nonEmptyString(entry["link"]) ?? `https://www.deezer.com/album/${id}`;
  const releaseDate = nonEmptyString(entry["release_date"]);
  return [
    {
      id,
      title,
      link,
      fans,
      recordType,
      ...(releaseDate !== undefined ? { releaseDate } : {}),
    },
  ];
};

const parsePlaylist = (entry: JsonRecord): readonly DeezerPlaylist[] => {
  const id = finiteNumber(entry["id"]);
  const title = nonEmptyString(entry["title"]);
  const nbTracks = finiteNumber(entry["nb_tracks"]);
  if (id === undefined || title === undefined || nbTracks === undefined) {
    return [];
  }
  const link =
    nonEmptyString(entry["link"]) ?? `https://www.deezer.com/playlist/${id}`;
  return [{ id, title, nbTracks, link }];
};

const isValidId = (id: number): boolean => Number.isSafeInteger(id) && id > 0;

const invalidId = (kind: string, id: number): DeezerError => ({
  type: "NotFoundError",
  message: `Invalid Deezer ${kind} id: ${String(id)}`,
});

export const createDeezerClient = (config: DeezerConfig): DeezerClient => {
  const baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
  const throttle = createThrottle(MIN_INTERVAL_MS);

  const fetchList = async <T>(
    path: string,
    params: Readonly<Record<string, string | number>>,
    parseEntry: (entry: JsonRecord) => readonly T[],
  ): Promise<Result<readonly T[], DeezerError>> => {
    const url = buildUrl(baseUrl, path, params);
    const responseResult = await throttle(() =>
      fetchResponse(url, { service: SERVICE, timeout: config.timeout }),
    );
    if (!responseResult.ok) {
      return responseResult;
    }
    const response = responseResult.value;
    if (!isOkStatus(response.status)) {
      return err(statusError(SERVICE, response.status));
    }
    const jsonResult = await readJson(response, SERVICE);
    if (!jsonResult.ok) {
      return jsonResult;
    }
    const body = jsonResult.value;
    const bodyError = toBodyError(body);
    if (bodyError !== undefined) {
      return err(bodyError);
    }
    if (!isRecord(body) || !Array.isArray(body["data"])) {
      return err(shapeError(SERVICE));
    }
    const data: readonly unknown[] = body["data"];
    return ok(
      data.flatMap((entry) => (isRecord(entry) ? parseEntry(entry) : [])),
    );
  };

  const fetchArtistList = <T>(
    artistId: number,
    suffix: string,
    limit: number,
    parseEntry: (entry: JsonRecord) => readonly T[],
  ): Promise<Result<readonly T[], DeezerError>> =>
    isValidId(artistId)
      ? fetchList(`/artist/${artistId}/${suffix}`, { limit }, parseEntry)
      : Promise.resolve(err(invalidId("artist", artistId)));

  return {
    searchArtists: (name, limit) =>
      fetchList("/search/artist", { q: name, limit }, parseArtist),
    getArtistTopTracks: (artistId, limit) =>
      fetchArtistList(artistId, "top", limit, parseTrack),
    getRelatedArtists: (artistId, limit) =>
      fetchArtistList(artistId, "related", limit, parseArtist),
    getArtistRadio: (artistId, limit) =>
      fetchArtistList(artistId, "radio", limit, parseTrack),
    getArtistAlbums: (artistId, limit) =>
      fetchArtistList(artistId, "albums", limit, parseAlbum),
    searchPlaylists: (
      query,
      limit,
    ): Promise<Result<readonly DeezerPlaylist[], DeezerError>> => {
      const trimmed = query.trim();
      return trimmed === "" || trimmed.length > MAX_QUERY_LENGTH
        ? Promise.resolve(
            err({ type: "NotFoundError", message: "Invalid playlist query" }),
          )
        : fetchList("/search/playlist", { q: trimmed, limit }, parsePlaylist);
    },
    getPlaylistTracks: (playlistId, limit, index = 0) =>
      isValidId(playlistId)
        ? fetchList(
            `/playlist/${playlistId}/tracks`,
            { limit, index },
            parseTrack,
          )
        : Promise.resolve(err(invalidId("playlist", playlistId))),
  };
};
