import { describe, expect, it } from "vitest";
import type { QueueTrack } from "@signalform/shared";
import {
  createRemoveQueueCommand,
  createReorderQueueCommand,
  findAppendedTrackIndex,
  findCurrentTrackIndex,
  findInsertedTrackIndex,
  planRestoreMove,
} from "./service.js";

describe("createRemoveQueueCommand", () => {
  it("returns remove command for a valid queue index", () => {
    const result = createRemoveQueueCommand(3);

    expect(result).toEqual({
      ok: true,
      value: {
        type: "remove",
        trackIndex: 3,
      },
    });
  });

  it("rejects negative queue indexes", () => {
    const result = createRemoveQueueCommand(-1);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual({
        type: "InvalidInput",
        message: "trackIndex must be a non-negative integer",
      });
    }
  });
});

describe("createReorderQueueCommand", () => {
  it("returns reorder command for valid indexes", () => {
    const result = createReorderQueueCommand(1, 4);

    expect(result).toEqual({
      ok: true,
      value: {
        type: "reorder",
        fromIndex: 1,
        toIndex: 4,
      },
    });
  });

  it("rejects identical source and destination indexes", () => {
    const result = createReorderQueueCommand(2, 2);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual({
        type: "InvalidInput",
        message: "fromIndex and toIndex must be different",
      });
    }
  });

  it("rejects out-of-range destination indexes", () => {
    const result = createReorderQueueCommand(2, 10000);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual({
        type: "InvalidInput",
        message: "toIndex must be a non-negative integer",
      });
    }
  });
});

const queueOf = (
  urls: readonly (string | undefined)[],
  currentIndex?: number,
): readonly QueueTrack[] =>
  urls.map((url, index) => ({
    id: String(index),
    position: index + 1,
    title: `Title ${index}`,
    artist: "Artist",
    album: "Album",
    duration: 180,
    isCurrent: index === currentIndex,
    ...(url === undefined ? {} : { url }),
  }));

const X = "tidal://inserted.flc";
const A = "tidal://a.flc";
const B = "tidal://b.flc";
const C = "tidal://c.flc";
const D = "tidal://d.flc";

const noCurrentTrack = {
  ok: false,
  error: { type: "InvalidResponse", message: "queue has no current track" },
};

const notFound = {
  ok: false,
  error: {
    type: "InvalidResponse",
    message: "inserted track not found in queue",
  },
};

describe("findCurrentTrackIndex", () => {
  it.each([
    { name: "first", current: 0 },
    { name: "in the middle", current: 1 },
    { name: "last", current: 2 },
  ])("returns the index of a current track that is $name", ({ current }) => {
    expect(findCurrentTrackIndex(queueOf([A, B, C], current))).toEqual({
      ok: true,
      value: current,
    });
  });

  it.each([
    { name: "a filled queue has no current track", urls: [A, B, C] },
    { name: "the queue is empty", urls: [] },
  ])("returns an error when $name", ({ urls }) => {
    expect(findCurrentTrackIndex(queueOf(urls))).toEqual(noCurrentTrack);
  });
});

describe("findInsertedTrackIndex", () => {
  it.each([
    {
      name: "behind the first track",
      before: queueOf([A, B, C], 0),
      after: queueOf([A, X, B, C], 0),
      expected: 1,
    },
    {
      name: "behind the last track",
      before: queueOf([A, B, C], 2),
      after: queueOf([A, B, C, X], 2),
      expected: 3,
    },
    {
      name: "with copies before, on and further behind the current track",
      before: queueOf([X, A, X, B, X], 2),
      after: queueOf([X, A, X, X, B, X], 2),
      expected: 3,
    },
  ])("returns the track directly behind: $name", (testCase) => {
    expect(findInsertedTrackIndex(testCase.before, testCase.after, X)).toEqual({
      ok: true,
      value: testCase.expected,
    });
  });

  it.each([
    {
      name: "as the last track",
      before: queueOf([A, B, C], 2),
      after: queueOf([A, B, C, X], 3),
      expected: 3,
    },
    {
      name: "with copies before and further behind it",
      before: queueOf([X, A, B, X], 1),
      after: queueOf([X, A, X, B, X], 2),
      expected: 2,
    },
  ])("returns the current track when it carries the URL: $name", (testCase) => {
    expect(findInsertedTrackIndex(testCase.before, testCase.after, X)).toEqual({
      ok: true,
      value: testCase.expected,
    });
  });

  it.each([
    {
      name: "before the current track after the user jumped ahead",
      before: queueOf([A, B, C, D], 0),
      after: queueOf([A, X, B, C, D], 3),
      expected: 1,
    },
    {
      name: "behind a track that was inserted in parallel",
      before: queueOf([A, B], 0),
      after: queueOf([A, C, X, B], 0),
      expected: 2,
    },
    {
      name: "nearest behind, although a copy before is closer",
      before: queueOf([A, X, B, C, D, X], 2),
      after: queueOf([A, X, B, C, D, X, A, X], 2),
      expected: 5,
    },
    {
      name: "nearest before when there is none behind",
      before: queueOf([X, A, B, C, D], 1),
      after: queueOf([X, A, X, B, C, D], 4),
      expected: 2,
    },
  ])("returns the URL found elsewhere: $name", (testCase) => {
    expect(findInsertedTrackIndex(testCase.before, testCase.after, X)).toEqual({
      ok: true,
      value: testCase.expected,
    });
  });

  it.each([
    {
      name: "the insert added nothing",
      before: queueOf([A, B], 0),
      after: queueOf([A, B], 0),
    },
    {
      name: "the queue grew by a track with another tidal URL",
      before: queueOf([A, B], 0),
      after: queueOf([A, "tidal://rewritten.flc", B], 0),
    },
    {
      name: "the current track is the last one",
      before: queueOf([A, B], 1),
      after: queueOf([A, B], 1),
    },
    {
      name: "tracks have no URL",
      before: queueOf([undefined, undefined], 0),
      after: queueOf([undefined, undefined, undefined], 0),
    },
  ])("returns an error for a tidal URL when $name", ({ before, after }) => {
    expect(findInsertedTrackIndex(before, after, X)).toEqual(notFound);
  });

  it("returns an error for an http URL when the queue grew by another URL", () => {
    expect(
      findInsertedTrackIndex(
        queueOf([A, B], 0),
        queueOf([A, "http://host/b%20c.mp3", B], 0),
        "http://host/b c.mp3",
      ),
    ).toEqual(notFound);
  });

  it.each([
    { name: "the queue is empty", after: queueOf([]) },
    { name: "no track is current", after: queueOf([A, X, B]) },
  ])("returns an error when $name after the insert", ({ after }) => {
    expect(findInsertedTrackIndex(queueOf([A, B], 0), after, X)).toEqual(
      noCurrentTrack,
    );
  });

  describe("with a file URL that LMS re-encodes", () => {
    const FILE = "file:///music/Bj\u00f6rk.flac";
    const ENCODED = "file:///music/Bj%C3%B6rk.flac";

    it.each([
      {
        name: "the queue grew",
        before: queueOf([A, B, C], 1),
        after: queueOf([A, B, ENCODED, C], 1),
        expected: 2,
      },
      {
        name: "the queue grew and the same track already followed",
        before: queueOf([A, B, ENCODED], 1),
        after: queueOf([A, B, ENCODED, ENCODED], 1),
        expected: 2,
      },
      {
        name: "LMS dropped a played track at the playlist limit",
        before: queueOf([A, B, C, D], 2),
        after: queueOf([B, C, ENCODED, D], 1),
        expected: 2,
      },
    ])(
      "returns the index behind the current track when $name",
      ({ before, after, expected }) => {
        expect(findInsertedTrackIndex(before, after, FILE)).toEqual({
          ok: true,
          value: expected,
        });
      },
    );

    it("prefers an exact match elsewhere over the track behind", () => {
      expect(
        findInsertedTrackIndex(
          queueOf([A, B, C, D], 0),
          queueOf([A, FILE, B, C, D], 3),
          FILE,
        ),
      ).toEqual({ ok: true, value: 1 });
    });

    it.each([
      {
        name: "the queue neither grew nor changed behind the current track",
        before: queueOf([A, B, C], 0),
        after: queueOf([A, B, C], 0),
      },
      {
        name: "the queue grew but nothing follows the current track",
        before: queueOf([A, B], 0),
        after: queueOf([A, ENCODED, B], 2),
      },
    ])("returns an error when $name", ({ before, after }) => {
      expect(findInsertedTrackIndex(before, after, FILE)).toEqual(notFound);
    });
  });
});

describe("findAppendedTrackIndex", () => {
  const FILE = "file:///music/Bj\u00f6rk - J\u00f3ga.flac";
  const ENCODED = "file:///music/Bj%C3%B6rk%20-%20J%C3%B3ga.flac";
  const ENCODED_LOWER = "file:///music/Bj%c3%b6rk%20-%20J%c3%b3ga.flac";
  const ENCODED_NFD = "file:///music/Bjo%CC%88rk%20-%20Jo%CC%81ga.flac";
  const RADIO = "file:///music/Radio%20Track.flac";
  const MALFORMED = "file:///music/100% Bj\u00f6rk.flac";
  const MALFORMED_ENCODED = "file:///music/100%25%20Bj%C3%B6rk.flac";

  const appendedNotFound = {
    ok: false,
    error: {
      type: "InvalidResponse",
      message: "appended track not found in queue",
    },
  };

  it.each([
    {
      name: "the URL also occurs earlier",
      after: queueOf([A, X, B, X], 0),
      expected: 3,
    },
    {
      name: "the radio appended tracks behind it",
      after: queueOf([A, B, X, C, D], 0),
      expected: 2,
    },
    {
      name: "the URL occurs earlier and the radio appended tracks behind it",
      after: queueOf([X, A, X, B, X, C, D], 1),
      expected: 4,
    },
    {
      name: "the queue was empty before",
      after: queueOf([X, C]),
      expected: 0,
    },
    {
      name: "tracks without a URL surround it",
      after: queueOf([undefined, X, undefined], 0),
      expected: 1,
    },
  ])("returns the last match when $name", ({ after, expected }) => {
    expect(findAppendedTrackIndex(after, X)).toEqual({
      ok: true,
      value: expected,
    });
  });

  it.each([
    {
      name: "a radio track behind it",
      after: queueOf([A, B, ENCODED, RADIO], 0),
      url: FILE,
      expected: 2,
    },
    {
      name: "a radio track in front of it",
      after: queueOf([A, B, RADIO, ENCODED], 0),
      url: FILE,
      expected: 3,
    },
    {
      name: "an earlier re-encoded copy and a radio track behind it",
      after: queueOf([ENCODED, A, ENCODED, RADIO], 1),
      url: FILE,
      expected: 2,
    },
    {
      name: "an earlier copy that matches exactly",
      after: queueOf([FILE, A, ENCODED, RADIO], 1),
      url: FILE,
      expected: 2,
    },
    {
      name: "an encoded request and a decoded queue entry",
      after: queueOf([A, FILE, RADIO], 0),
      url: ENCODED,
      expected: 1,
    },
    {
      name: "lower-case escapes",
      after: queueOf([A, ENCODED_LOWER, RADIO], 0),
      url: ENCODED,
      expected: 1,
    },
    {
      name: "decomposed umlauts",
      after: queueOf([A, ENCODED_NFD, RADIO], 0),
      url: FILE,
      expected: 1,
    },
    {
      name: "a malformed percent sequence that LMS kept",
      after: queueOf([MALFORMED, A, MALFORMED, RADIO], 1),
      url: MALFORMED,
      expected: 2,
    },
    {
      name: "a malformed percent sequence that LMS encoded",
      after: queueOf([A, MALFORMED_ENCODED, RADIO], 0),
      url: MALFORMED,
      expected: 1,
    },
    {
      name: "a malformed URL elsewhere in the queue",
      after: queueOf([MALFORMED, ENCODED, MALFORMED], 0),
      url: FILE,
      expected: 1,
    },
  ])("finds a file URL with $name", ({ after, url, expected }) => {
    expect(findAppendedTrackIndex(after, url)).toEqual({
      ok: true,
      value: expected,
    });
  });

  it("finds a re-encoded file URL when LMS dropped a track at the playlist limit", () => {
    const before = queueOf([A, B, C, D], 2);
    const after = queueOf([B, C, ENCODED, RADIO], 1);

    expect(after).toHaveLength(before.length);
    expect(findAppendedTrackIndex(after, FILE)).toEqual({ ok: true, value: 2 });
  });

  it.each([
    {
      name: "a tidal URL is missing",
      after: queueOf([A, B, C], 0),
      url: X,
    },
    {
      name: "an http URL is only present re-encoded",
      after: queueOf([A, B, "http://host/b%20c.mp3"], 0),
      url: "http://host/b c.mp3",
    },
    {
      name: "a file URL is missing behind a radio track",
      after: queueOf([A, B, RADIO], 0),
      url: FILE,
    },
    {
      name: "a malformed file URL is missing",
      after: queueOf([A, ENCODED], 0),
      url: MALFORMED,
    },
    {
      name: "the queue is empty",
      after: queueOf([]),
      url: FILE,
    },
  ])("returns an error when $name", ({ after, url }) => {
    expect(findAppendedTrackIndex(after, url)).toEqual(appendedNotFound);
  });
});

describe("planRestoreMove", () => {
  it.each([
    { name: "to the middle", target: 2 },
    { name: "to the start", target: 0 },
    { name: "to the last index, behind radio tracks", target: 6 },
  ])("moves the appended track $name", ({ target }) => {
    expect(planRestoreMove(4, target, 7)).toEqual({
      ok: true,
      value: { fromIndex: 4, toIndex: target },
    });
  });

  it.each([
    { name: "equals the appended index", target: 4 },
    { name: "is one beyond the last index", target: 7 },
    { name: "is far beyond the end", target: 50 },
  ])("plans no move when the target $name", ({ target }) => {
    expect(planRestoreMove(4, target, 7)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it.each([-1, 1.5, Number.NaN, 10000])(
    "rejects %d as a target index",
    (target) => {
      expect(planRestoreMove(4, target, 7)).toEqual({
        ok: false,
        error: {
          type: "InvalidInput",
          message: "targetIndex must be a non-negative integer",
        },
      });
    },
  );
});
