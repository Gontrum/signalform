import { err, ok, type Result } from "@signalform/shared";
import type { JsonRecord } from "../../../infrastructure/jsonFileStore.js";
import type { RadioUrlCounts } from "./radio-urls.js";

type PersistedGenreRadioContext = {
  readonly genreName: string;
  readonly page: number;
};

type PersistedPersonalRadioContext = {
  readonly username: string;
  readonly seedArtists: readonly string[];
  readonly cycle: number;
};

type PersistedLovedRadioContext = {
  readonly username: string;
};

export type PersistedRadioState = {
  readonly isEnabled: boolean;
  readonly radioUrlCounts: RadioUrlCounts;
  readonly recentArtists: readonly string[];
  readonly genreRadioContext?: PersistedGenreRadioContext;
  readonly personalRadioContext?: PersistedPersonalRadioContext;
  readonly lovedRadioContext?: PersistedLovedRadioContext;
};

const PERSISTED_RADIO_STATE_VERSION = 1;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const isPositiveInteger = (value: unknown): value is number =>
  isNonNegativeInteger(value) && value > 0;

const keepNonEmptyStrings = (values: readonly unknown[]): readonly string[] =>
  values.filter(isNonEmptyString);

const parseUrlCounts = (value: unknown): RadioUrlCounts | undefined =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([urlKey, count]) =>
          urlKey.length > 0 && isPositiveInteger(count)
            ? [[urlKey, count] as const]
            : [],
        ),
      )
    : undefined;

const parseRecentArtists = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value) ? keepNonEmptyStrings(value) : undefined;

const parseGenreRadioContext = (
  value: unknown,
): PersistedGenreRadioContext | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const { genreName, page } = value;
  return isNonEmptyString(genreName) && isNonNegativeInteger(page)
    ? { genreName, page }
    : undefined;
};

const parsePersonalRadioContext = (
  value: unknown,
): PersistedPersonalRadioContext | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const { username, seedArtists, cycle } = value;
  return isNonEmptyString(username) &&
    Array.isArray(seedArtists) &&
    isNonNegativeInteger(cycle)
    ? { username, seedArtists: keepNonEmptyStrings(seedArtists), cycle }
    : undefined;
};

const parseLovedRadioContext = (
  value: unknown,
): PersistedLovedRadioContext | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const { username } = value;
  return isNonEmptyString(username) ? { username } : undefined;
};

const pickContexts = (
  genreRadioContext: PersistedGenreRadioContext | undefined,
  personalRadioContext: PersistedPersonalRadioContext | undefined,
  lovedRadioContext: PersistedLovedRadioContext | undefined,
): Pick<
  PersistedRadioState,
  "genreRadioContext" | "personalRadioContext" | "lovedRadioContext"
> => ({
  ...(genreRadioContext === undefined ? {} : { genreRadioContext }),
  ...(personalRadioContext === undefined ? {} : { personalRadioContext }),
  ...(lovedRadioContext === undefined ? {} : { lovedRadioContext }),
});

export const serializeRadioState = (state: PersistedRadioState): string =>
  JSON.stringify({
    version: PERSISTED_RADIO_STATE_VERSION,
    isEnabled: state.isEnabled,
    radioUrlCounts: state.radioUrlCounts,
    recentArtists: state.recentArtists,
    ...pickContexts(
      state.genreRadioContext,
      state.personalRadioContext,
      state.lovedRadioContext,
    ),
  });

export const parsePersistedRadioState = (
  record: JsonRecord,
): Result<PersistedRadioState, string> => {
  if (record["version"] !== PERSISTED_RADIO_STATE_VERSION) {
    return err(
      `radio state version must be ${PERSISTED_RADIO_STATE_VERSION}, got ${String(record["version"])}`,
    );
  }

  const isEnabled = record["isEnabled"];
  if (typeof isEnabled !== "boolean") {
    return err("radio state isEnabled must be a boolean");
  }

  const radioUrlCounts = parseUrlCounts(record["radioUrlCounts"]);
  if (radioUrlCounts === undefined) {
    return err("radio state radioUrlCounts must be an object");
  }

  const recentArtists = parseRecentArtists(record["recentArtists"]);
  if (recentArtists === undefined) {
    return err("radio state recentArtists must be an array");
  }

  return ok({
    isEnabled,
    radioUrlCounts,
    recentArtists,
    ...pickContexts(
      parseGenreRadioContext(record["genreRadioContext"]),
      parsePersonalRadioContext(record["personalRadioContext"]),
      parseLovedRadioContext(record["lovedRadioContext"]),
    ),
  });
};
