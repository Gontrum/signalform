import { err, type Result } from "@signalform/shared";
import type { HttpSourceError } from "../../http-source.js";
import type { DiscoveryError } from "../types.js";
import { toDiscoveryError } from "./results.js";

export type WriteTrack = {
  readonly artist: string;
  readonly track: string;
  readonly duration?: number;
};

type SubmissionTrack = Omit<WriteTrack, "duration"> & {
  readonly durationMs?: number;
};

export const toWriteResult = <T>(
  result: Result<T, HttpSourceError>,
): Result<T, DiscoveryError> =>
  result.ok ? result : err(toDiscoveryError(result.error));

export const durationMs = (duration?: number): number | undefined =>
  duration !== undefined && duration > 0 ? duration * 1000 : undefined;

export const toSubmissionTrack = (params: WriteTrack): SubmissionTrack => {
  const ms = durationMs(params.duration);
  return {
    artist: params.artist,
    track: params.track,
    ...(ms !== undefined ? { durationMs: ms } : {}),
  };
};
