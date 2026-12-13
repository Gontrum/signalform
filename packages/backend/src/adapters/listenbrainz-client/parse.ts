import { isRecord } from "../lms-client/execute.js";

export type JsonRecord = Readonly<Record<string, unknown>>;

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

export const finiteNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

export const nestedName = (value: unknown): string | undefined =>
  isRecord(value) ? nonEmptyString(value["name"]) : undefined;

export const validMbid = (value: unknown): string | undefined => {
  const mbid = nonEmptyString(value);
  return mbid !== undefined && UUID_PATTERN.test(mbid)
    ? mbid.toLowerCase()
    : undefined;
};

export const parseRecords = <T>(
  list: readonly unknown[],
  parseEntry: (entry: JsonRecord) => readonly T[],
): readonly T[] =>
  list.flatMap((entry) => (isRecord(entry) ? parseEntry(entry) : []));
