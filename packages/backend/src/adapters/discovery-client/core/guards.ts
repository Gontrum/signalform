import type { DiscogsError } from "../../discogs-client/index.js";
import type { HttpSourceError } from "../../http-source.js";
import type { LbListen } from "../../listenbrainz-client/index.js";
import type {
  MusicBrainzEntityDetails,
  MusicBrainzReleaseGroup,
} from "../../musicbrainz-client/index.js";

export const isMusicBrainzReleaseGroup = (
  value: unknown,
): value is MusicBrainzReleaseGroup =>
  typeof value === "object" &&
  value !== null &&
  "mbid" in value &&
  typeof value.mbid === "string" &&
  "title" in value &&
  typeof value.title === "string" &&
  "artist" in value &&
  typeof value.artist === "string" &&
  "score" in value &&
  typeof value.score === "number";

export const isMusicBrainzDetails = (
  value: unknown,
): value is MusicBrainzEntityDetails =>
  typeof value === "object" &&
  value !== null &&
  "mbid" in value &&
  typeof value.mbid === "string" &&
  "name" in value &&
  typeof value.name === "string" &&
  "genres" in value &&
  Array.isArray(value.genres);

export const isLbListen = (value: unknown): value is LbListen =>
  typeof value === "object" &&
  value !== null &&
  "listenedAt" in value &&
  typeof value.listenedAt === "number" &&
  "artist" in value &&
  typeof value.artist === "string" &&
  "track" in value &&
  typeof value.track === "string";

export const isListenArray = (value: unknown): value is readonly LbListen[] =>
  Array.isArray(value) && value.every(isLbListen);

export const toHttpSourceError = (error: DiscogsError): HttpSourceError => {
  if (error.type === "NotConfigured") {
    return { type: "NotConfigured", message: error.message };
  }
  if (error.type === "HttpError" && error.status === 404) {
    return { type: "NotFoundError", message: error.message };
  }
  if (error.type === "HttpError") {
    return { type: "ApiError", code: error.status, message: error.message };
  }
  return error;
};
