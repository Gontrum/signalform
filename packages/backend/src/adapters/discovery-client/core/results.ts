import type { HttpSourceError } from "../../http-source.js";
import type { DiscoveryError } from "../types.js";
import type { MusicBrainzRecording } from "../../musicbrainz-client/index.js";
import { normalizeName } from "./normalize.js";

export const NOT_FOUND_CODE = 6;

export type Miss =
  | { readonly kind: "none" }
  | { readonly kind: "open" }
  | { readonly kind: "error"; readonly error: HttpSourceError };

export const NONE: Miss = { kind: "none" };

export const isTransient = (error: HttpSourceError): boolean =>
  error.type === "NetworkError" ||
  error.type === "TimeoutError" ||
  error.type === "RateLimitError" ||
  (error.type === "ApiError" && error.code >= 500);

export const toDiscoveryError = (error: HttpSourceError): DiscoveryError =>
  error.type === "NotFoundError"
    ? { type: "NotFoundError", code: NOT_FOUND_CODE, message: error.message }
    : error;

export const combineMisses = (
  primary: Miss,
  fallback: Miss,
): DiscoveryError => {
  if (primary.kind === "open" && fallback.kind === "open") {
    return {
      type: "CircuitOpenError",
      message: "All discovery sources are unavailable (circuits open)",
    };
  }
  if (fallback.kind === "error") {
    return toDiscoveryError(fallback.error);
  }
  if (primary.kind === "error") {
    return toDiscoveryError(primary.error);
  }
  return {
    type: "NotFoundError",
    code: NOT_FOUND_CODE,
    message: "No discovery results found",
  };
};

export const pickRecording = (
  artist: string,
  track: string,
  recordings: readonly MusicBrainzRecording[],
): MusicBrainzRecording | undefined => {
  const artistKey = normalizeName(artist);
  const titleKey = normalizeName(track);
  if (artistKey === "" || titleKey === "") {
    return undefined;
  }
  return recordings.find(
    (recording) =>
      normalizeName(recording.artist) === artistKey &&
      normalizeName(recording.title) === titleKey,
  );
};

export const recordingKey = (artist: string, track: string): string => {
  const artistKey = normalizeName(artist);
  const trackKey = normalizeName(track);
  return artistKey === "" || trackKey === ""
    ? ""
    : `${artistKey}\u0000${trackKey}`;
};

export const isSeedTrack =
  (artist: string, track: string) =>
  (candidate: { readonly artist: string; readonly name: string }): boolean =>
    normalizeName(candidate.artist) === normalizeName(artist) &&
    normalizeName(candidate.name) === normalizeName(track);
