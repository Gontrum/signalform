import { describe, expect, it } from "vitest";
import {
  parsePersistedRadioState,
  serializeRadioState,
  type PersistedRadioState,
} from "./persisted-state.js";

const FULL_STATE: PersistedRadioState = {
  isEnabled: false,
  radioUrlCounts: { "tidal://1.flc": 2, "file:///music/a.flac": 1 },
  recentArtists: ["Zola Jesus", "Autechre", "Burial"],
  genreRadioContext: { genreName: "ambient", page: 3 },
  personalRadioContext: {
    username: "listener",
    seedArtists: ["Stars of the Lid", "Grouper"],
    cycle: 4,
  },
  lovedRadioContext: { username: "listener" },
};

const BARE_STATE: PersistedRadioState = {
  isEnabled: true,
  radioUrlCounts: {},
  recentArtists: [],
};

const VALID_RECORD = {
  version: 1,
  isEnabled: true,
  radioUrlCounts: { "tidal://1.flc": 1 },
  recentArtists: ["Burial"],
  genreRadioContext: { genreName: "ambient", page: 0 },
  personalRadioContext: {
    username: "listener",
    seedArtists: ["Grouper"],
    cycle: 0,
  },
  lovedRadioContext: { username: "listener" },
};

const roundTrip = (state: PersistedRadioState): unknown =>
  parsePersistedRadioState(JSON.parse(serializeRadioState(state)));

describe("serializeRadioState", () => {
  it("writes version 1 alongside the state fields", () => {
    expect(JSON.parse(serializeRadioState(FULL_STATE))).toStrictEqual({
      version: 1,
      ...FULL_STATE,
    });
  });

  it("omits absent contexts", () => {
    expect(JSON.parse(serializeRadioState(BARE_STATE))).toStrictEqual({
      version: 1,
      isEnabled: true,
      radioUrlCounts: {},
      recentArtists: [],
    });
  });

  it("omits contexts that are explicitly undefined", () => {
    const serialized = serializeRadioState({
      ...BARE_STATE,
      ...{ genreRadioContext: undefined },
    } as PersistedRadioState);

    expect(Object.keys(JSON.parse(serialized))).toStrictEqual([
      "version",
      "isEnabled",
      "radioUrlCounts",
      "recentArtists",
    ]);
  });
});

describe("round trip", () => {
  it("restores a state with all three contexts", () => {
    expect(roundTrip(FULL_STATE)).toStrictEqual({
      ok: true,
      value: FULL_STATE,
    });
  });

  it("restores a state without contexts", () => {
    expect(roundTrip(BARE_STATE)).toStrictEqual({
      ok: true,
      value: BARE_STATE,
    });
  });
});

describe("parsePersistedRadioState — rejected records", () => {
  it.each([
    ["missing version", { ...VALID_RECORD, version: undefined }],
    ["newer version", { ...VALID_RECORD, version: 2 }],
    ["version as string", { ...VALID_RECORD, version: "1" }],
    ["isEnabled as string", { ...VALID_RECORD, isEnabled: "true" }],
    ["isEnabled missing", { ...VALID_RECORD, isEnabled: undefined }],
    ["radioUrlCounts as array", { ...VALID_RECORD, radioUrlCounts: [] }],
    ["radioUrlCounts as string", { ...VALID_RECORD, radioUrlCounts: "{}" }],
    ["radioUrlCounts as null", { ...VALID_RECORD, radioUrlCounts: null }],
    ["recentArtists as object", { ...VALID_RECORD, recentArtists: {} }],
    ["recentArtists as string", { ...VALID_RECORD, recentArtists: "Burial" }],
    ["recentArtists missing", { ...VALID_RECORD, recentArtists: undefined }],
  ])("returns err for %s", (_label, record) => {
    const result = parsePersistedRadioState(record);

    expect(result.ok).toBe(false);
  });

  it("names the offending field in the error", () => {
    expect(
      parsePersistedRadioState({ ...VALID_RECORD, version: 2 }),
    ).toStrictEqual({
      ok: false,
      error: "radio state version must be 1, got 2",
    });
    expect(
      parsePersistedRadioState({ ...VALID_RECORD, isEnabled: 1 }),
    ).toStrictEqual({
      ok: false,
      error: "radio state isEnabled must be a boolean",
    });
    expect(
      parsePersistedRadioState({ ...VALID_RECORD, radioUrlCounts: [] }),
    ).toStrictEqual({
      ok: false,
      error: "radio state radioUrlCounts must be an object",
    });
    expect(
      parsePersistedRadioState({ ...VALID_RECORD, recentArtists: {} }),
    ).toStrictEqual({
      ok: false,
      error: "radio state recentArtists must be an array",
    });
  });
});

describe("parsePersistedRadioState — filtering", () => {
  it("keeps only url counts with a non-empty key and a positive integer value", () => {
    const result = parsePersistedRadioState({
      ...VALID_RECORD,
      radioUrlCounts: { a: 2, b: 0, c: -1, d: 1.5, e: "3", "": 1 },
    });

    expect(result.ok && result.value.radioUrlCounts).toStrictEqual({ a: 2 });
  });

  it("keeps only non-empty string artists in their stored order", () => {
    const result = parsePersistedRadioState({
      ...VALID_RECORD,
      recentArtists: ["Zola Jesus", 7, "", null, "Autechre", {}, "Burial"],
    });

    expect(result.ok && result.value.recentArtists).toStrictEqual([
      "Zola Jesus",
      "Autechre",
      "Burial",
    ]);
  });

  it("keeps only non-empty string seed artists in their stored order", () => {
    const result = parsePersistedRadioState({
      ...VALID_RECORD,
      personalRadioContext: {
        username: "listener",
        seedArtists: ["Grouper", "", 3, "Actress"],
        cycle: 2,
      },
    });

    expect(result.ok && result.value.personalRadioContext).toStrictEqual({
      username: "listener",
      seedArtists: ["Grouper", "Actress"],
      cycle: 2,
    });
  });

  it("ignores unknown fields at every level", () => {
    const result = parsePersistedRadioState({
      ...VALID_RECORD,
      isProcessing: true,
      suppressedQueueEnd: { trackId: "1" },
      genreRadioContext: { genreName: "ambient", page: 0, extra: "x" },
      lovedRadioContext: { username: "listener", extra: 1 },
    });

    const { version: _version, ...expected } = VALID_RECORD;
    expect(result).toStrictEqual({ ok: true, value: expected });
  });
});

describe("parsePersistedRadioState — malformed contexts are dropped", () => {
  const { version: _version, ...validState } = VALID_RECORD;

  it.each([
    ["not an object", "ambient"],
    ["an array", ["ambient", 1]],
    ["null", null],
    ["empty genreName", { genreName: "", page: 1 }],
    ["numeric genreName", { genreName: 5, page: 1 }],
    ["negative page", { genreName: "ambient", page: -1 }],
    ["fractional page", { genreName: "ambient", page: 1.5 }],
    ["string page", { genreName: "ambient", page: "1" }],
    ["missing page", { genreName: "ambient" }],
  ])("drops a genre context with %s", (_label, genreRadioContext) => {
    const { genreRadioContext: _dropped, ...expected } = validState;

    expect(
      parsePersistedRadioState({ ...VALID_RECORD, genreRadioContext }),
    ).toStrictEqual({ ok: true, value: expected });
  });

  it.each([
    ["not an object", 4],
    ["empty username", { username: "", seedArtists: [], cycle: 0 }],
    ["missing username", { seedArtists: [], cycle: 0 }],
    ["seedArtists as string", { username: "l", seedArtists: "a", cycle: 0 }],
    ["missing seedArtists", { username: "l", cycle: 0 }],
    ["negative cycle", { username: "l", seedArtists: [], cycle: -2 }],
    ["fractional cycle", { username: "l", seedArtists: [], cycle: 0.5 }],
    ["string cycle", { username: "l", seedArtists: [], cycle: "0" }],
  ])("drops a personal context with %s", (_label, personalRadioContext) => {
    const { personalRadioContext: _dropped, ...expected } = validState;

    expect(
      parsePersistedRadioState({ ...VALID_RECORD, personalRadioContext }),
    ).toStrictEqual({ ok: true, value: expected });
  });

  it.each([
    ["not an object", true],
    ["empty username", { username: "" }],
    ["numeric username", { username: 9 }],
    ["missing username", {}],
  ])("drops a loved context with %s", (_label, lovedRadioContext) => {
    const { lovedRadioContext: _dropped, ...expected } = validState;

    expect(
      parsePersistedRadioState({ ...VALID_RECORD, lovedRadioContext }),
    ).toStrictEqual({ ok: true, value: expected });
  });
});
