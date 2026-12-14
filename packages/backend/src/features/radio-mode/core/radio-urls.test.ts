import { describe, expect, it } from "vitest";
import type { QueueTrack } from "@signalform/shared";
import {
  addRadioUrls,
  clampRadioUrlCounts,
  getUpcomingRadioTrackIndexes,
  projectRadioQueue,
  removeRadioTrackAtPosition,
  removeRadioTracksAtPositions,
  type RadioUrlCounts,
} from "./radio-urls.js";

const makeTrack = (overrides: Partial<QueueTrack> = {}): QueueTrack => ({
  id: "track-1",
  position: 1,
  title: "Track",
  artist: "Artist",
  album: "Album",
  duration: 180,
  isCurrent: false,
  ...overrides,
});

const addedByById = (
  tracks: readonly QueueTrack[],
): Readonly<Record<string, "user" | "radio" | undefined>> =>
  Object.fromEntries(tracks.map((track) => [track.id, track.addedBy]));

const interleavedQueue: readonly QueueTrack[] = [
  makeTrack({ id: "user-a", position: 1, url: "url://a" }),
  makeTrack({ id: "radio-b", position: 2, url: "url://b" }),
  makeTrack({ id: "user-c", position: 3, url: "url://c" }),
  makeTrack({ id: "radio-d", position: 4, url: "url://d" }),
];
const interleavedCounts: RadioUrlCounts = { "url://d": 1, "url://b": 1 };

const duplicateQueue: readonly QueueTrack[] = [
  makeTrack({ id: "dup-first", position: 1, url: "url://dup" }),
  makeTrack({ id: "other", position: 2, url: "url://other" }),
  makeTrack({ id: "dup-last", position: 3, url: "url://dup" }),
  makeTrack({ id: "tail-user", position: 4, url: "url://tail" }),
];

describe("addRadioUrls", () => {
  it("adds a new key with count 1", () => {
    expect(addRadioUrls({ "url://a": 2 }, ["url://b"])).toEqual({
      "url://a": 2,
      "url://b": 1,
    });
  });

  it("increments an existing key", () => {
    expect(addRadioUrls({ "url://a": 2, "url://b": 1 }, ["url://a"])).toEqual({
      "url://a": 3,
      "url://b": 1,
    });
  });

  it("adds 2 when the same key appears twice in one call", () => {
    expect(addRadioUrls({}, ["url://a", "url://b", "url://a"])).toEqual({
      "url://a": 2,
      "url://b": 1,
    });
  });

  it("does not mutate the input counts", () => {
    const counts: RadioUrlCounts = { "url://a": 1 };
    addRadioUrls(counts, ["url://a"]);
    expect(counts).toEqual({ "url://a": 1 });
  });

  it("treats keys that collide with Object.prototype members as plain keys", () => {
    expect(addRadioUrls({}, ["toString", "toString"])).toEqual({ toString: 2 });
  });
});

describe("projectRadioQueue", () => {
  it("marks interleaved radio tracks and reports the first radio index", () => {
    const projection = projectRadioQueue(interleavedQueue, interleavedCounts);

    expect(addedByById(projection.tracks)).toEqual({
      "user-a": "user",
      "radio-b": "radio",
      "user-c": "user",
      "radio-d": "radio",
    });
    expect(projection.radioBoundaryIndex).toBe(1);
    expect(projection.tracks.map((track) => track.id)).toEqual([
      "user-a",
      "radio-b",
      "user-c",
      "radio-d",
    ]);
  });

  it("marks only the last occurrence when a URL appears twice with count 1", () => {
    const projection = projectRadioQueue(duplicateQueue, { "url://dup": 1 });

    expect(addedByById(projection.tracks)).toEqual({
      "dup-first": "user",
      other: "user",
      "dup-last": "radio",
      "tail-user": "user",
    });
    expect(projection.radioBoundaryIndex).toBe(2);
  });

  it("marks both occurrences when a URL appears twice with count 2", () => {
    const projection = projectRadioQueue(duplicateQueue, { "url://dup": 2 });

    expect(addedByById(projection.tracks)).toEqual({
      "dup-first": "radio",
      other: "user",
      "dup-last": "radio",
      "tail-user": "user",
    });
    expect(projection.radioBoundaryIndex).toBe(0);
  });

  it("projects tracks without a usable url as user", () => {
    const projection = projectRadioQueue(
      [
        makeTrack({ id: "no-url", position: 1 }),
        makeTrack({ id: "blank-url", position: 2, url: "   " }),
        makeTrack({ id: "radio-a", position: 3, url: "url://a" }),
        makeTrack({ id: "no-url-tail", position: 4, addedBy: "radio" }),
      ],
      { "url://a": 1, "": 3, undefined: 3 },
    );

    expect(addedByById(projection.tracks)).toEqual({
      "no-url": "user",
      "blank-url": "user",
      "radio-a": "radio",
      "no-url-tail": "user",
    });
    expect(projection.radioBoundaryIndex).toBe(2);
  });

  it("returns no tracks and a null boundary for an empty queue", () => {
    expect(projectRadioQueue([], { "url://a": 1 })).toEqual({
      tracks: [],
      radioBoundaryIndex: null,
    });
  });

  it("ignores counts for URLs that are not in the queue", () => {
    const projection = projectRadioQueue(interleavedQueue, {
      "url://gone": 4,
      "url://c": 1,
    });

    expect(addedByById(projection.tracks)).toEqual({
      "user-a": "user",
      "radio-b": "user",
      "user-c": "radio",
      "radio-d": "user",
    });
    expect(projection.radioBoundaryIndex).toBe(2);
  });

  it("returns a null boundary when nothing is radio", () => {
    const projection = projectRadioQueue(interleavedQueue, {});

    expect(addedByById(projection.tracks)).toEqual({
      "user-a": "user",
      "radio-b": "user",
      "user-c": "user",
      "radio-d": "user",
    });
    expect(projection.radioBoundaryIndex).toBeNull();
  });

  it("keeps each URL's marking when the queue is reordered", () => {
    const reordered: readonly QueueTrack[] = [
      makeTrack({ id: "radio-d", position: 1, url: "url://d" }),
      makeTrack({ id: "user-c", position: 2, url: "url://c" }),
      makeTrack({ id: "user-a", position: 3, url: "url://a" }),
      makeTrack({ id: "radio-b", position: 4, url: "url://b" }),
    ];

    const projection = projectRadioQueue(reordered, interleavedCounts);

    expect(addedByById(projection.tracks)).toEqual({
      "radio-d": "radio",
      "user-c": "user",
      "user-a": "user",
      "radio-b": "radio",
    });
    expect(projection.radioBoundaryIndex).toBe(0);
  });

  it("uses array order, not position values, to pick the last occurrence", () => {
    const projection = projectRadioQueue(
      [
        makeTrack({ id: "dup-array-first", position: 9, url: "url://dup" }),
        makeTrack({ id: "other", position: 5, url: "url://other" }),
        makeTrack({ id: "dup-array-last", position: 2, url: "url://dup" }),
      ],
      { "url://dup": 1 },
    );

    expect(addedByById(projection.tracks)).toEqual({
      "dup-array-first": "user",
      other: "user",
      "dup-array-last": "radio",
    });
    expect(projection.radioBoundaryIndex).toBe(2);
  });

  it("matches URLs after trimming surrounding whitespace", () => {
    const projection = projectRadioQueue(
      [
        makeTrack({ id: "padded", position: 1, url: "  url://a  " }),
        makeTrack({ id: "plain", position: 2, url: "url://b" }),
      ],
      { "url://a": 1 },
    );

    expect(addedByById(projection.tracks)).toEqual({
      padded: "radio",
      plain: "user",
    });
  });
});

describe("removeRadioTrackAtPosition", () => {
  it("deletes the key when the only radio occurrence is removed", () => {
    expect(
      removeRadioTrackAtPosition(interleavedQueue, interleavedCounts, 2),
    ).toEqual({ "url://d": 1 });
  });

  it("decrements the count when more radio occurrences remain", () => {
    expect(
      removeRadioTrackAtPosition(
        duplicateQueue,
        { "url://dup": 2, "url://tail": 1 },
        1,
      ),
    ).toEqual({ "url://dup": 1, "url://tail": 1 });
  });

  it("leaves counts unchanged when a user track is removed", () => {
    expect(
      removeRadioTrackAtPosition(interleavedQueue, interleavedCounts, 3),
    ).toEqual({ "url://d": 1, "url://b": 1 });
  });

  it("keeps the count when the user occurrence of a duplicate URL is removed", () => {
    expect(
      removeRadioTrackAtPosition(duplicateQueue, { "url://dup": 1 }, 1),
    ).toEqual({ "url://dup": 1 });
  });

  it("drops the key when the radio occurrence of a duplicate URL is removed", () => {
    expect(
      removeRadioTrackAtPosition(duplicateQueue, { "url://dup": 1 }, 3),
    ).toEqual({});
  });

  it("leaves counts unchanged for an unknown position", () => {
    expect(
      removeRadioTrackAtPosition(interleavedQueue, interleavedCounts, 99),
    ).toEqual({ "url://d": 1, "url://b": 1 });
    expect(
      removeRadioTrackAtPosition(interleavedQueue, interleavedCounts, 0),
    ).toEqual({ "url://d": 1, "url://b": 1 });
  });

  it("resolves the track by its position field rather than its array index", () => {
    const sparseQueue: readonly QueueTrack[] = [
      makeTrack({ id: "radio-a", position: 5, url: "url://a" }),
      makeTrack({ id: "user-b", position: 6, url: "url://b" }),
    ];

    expect(
      removeRadioTrackAtPosition(sparseQueue, { "url://a": 1 }, 5),
    ).toEqual({});
    expect(
      removeRadioTrackAtPosition(sparseQueue, { "url://a": 1 }, 1),
    ).toEqual({ "url://a": 1 });
  });
});

describe("removeRadioTracksAtPositions", () => {
  const withoutPositions = (
    tracks: readonly QueueTrack[],
    positions: readonly number[],
  ): readonly QueueTrack[] =>
    tracks.filter((track) => !positions.includes(track.position));

  const mixedQueue: readonly QueueTrack[] = [
    makeTrack({ id: "user-a", position: 1, url: "url://a" }),
    makeTrack({ id: "radio-b", position: 2, url: "url://b" }),
    makeTrack({ id: "dup-user", position: 3, url: "url://dup" }),
    makeTrack({ id: "user-c", position: 4, url: "url://c" }),
    makeTrack({ id: "dup-radio-1", position: 5, url: "url://dup" }),
    makeTrack({ id: "radio-d", position: 6, url: "url://d" }),
    makeTrack({ id: "dup-radio-2", position: 7, url: "url://dup" }),
  ];
  const mixedCounts: RadioUrlCounts = {
    "url://b": 1,
    "url://dup": 2,
    "url://d": 1,
  };

  it("drops the key when both radio occurrences of one URL are removed", () => {
    const queue: readonly QueueTrack[] = [
      makeTrack({ id: "dup-1", position: 1, url: "url://dup" }),
      makeTrack({ id: "radio-keep", position: 2, url: "url://keep" }),
      makeTrack({ id: "dup-2", position: 3, url: "url://dup" }),
    ];

    const counts = removeRadioTracksAtPositions(
      queue,
      { "url://dup": 2, "url://keep": 1 },
      [1, 3],
    );

    expect(counts).toEqual({ "url://keep": 1 });
    expect(
      addedByById(
        projectRadioQueue(withoutPositions(queue, [1, 3]), counts).tracks,
      ),
    ).toEqual({ "radio-keep": "radio" });
  });

  it("leaves the user occurrence as user when the two radio duplicates are removed", () => {
    const queue: readonly QueueTrack[] = [
      makeTrack({ id: "dup-user", position: 1, url: "url://dup" }),
      makeTrack({ id: "dup-radio-1", position: 2, url: "url://dup" }),
      makeTrack({ id: "dup-radio-2", position: 3, url: "url://dup" }),
    ];

    const counts = removeRadioTracksAtPositions(
      queue,
      { "url://dup": 2 },
      [2, 3],
    );

    expect(counts).toEqual({});
    expect(
      addedByById(
        projectRadioQueue(withoutPositions(queue, [2, 3]), counts).tracks,
      ),
    ).toEqual({ "dup-user": "user" });
  });

  it.each([
    { order: "descending", positions: [7, 5, 4, 2] },
    { order: "ascending", positions: [2, 4, 5, 7] },
    { order: "shuffled", positions: [5, 2, 7, 4] },
  ])("removes a mixed batch given in $order order", ({ positions }) => {
    const counts = removeRadioTracksAtPositions(
      mixedQueue,
      mixedCounts,
      positions,
    );

    expect(counts).toEqual({ "url://d": 1 });
    expect(
      addedByById(
        projectRadioQueue(withoutPositions(mixedQueue, positions), counts)
          .tracks,
      ),
    ).toEqual({
      "user-a": "user",
      "dup-user": "user",
      "radio-d": "radio",
    });
  });

  it("counts a duplicated position once", () => {
    const counts = removeRadioTracksAtPositions(
      mixedQueue,
      mixedCounts,
      [7, 2, 7, 7, 2],
    );

    expect(counts).toEqual({ "url://dup": 1, "url://d": 1 });
    expect(
      addedByById(
        projectRadioQueue(withoutPositions(mixedQueue, [7, 2]), counts).tracks,
      ),
    ).toEqual({
      "user-a": "user",
      "dup-user": "user",
      "user-c": "user",
      "dup-radio-1": "radio",
      "radio-d": "radio",
    });
  });

  it("ignores unknown positions", () => {
    const counts = removeRadioTracksAtPositions(
      mixedQueue,
      mixedCounts,
      [99, 6, 0, -1],
    );

    expect(counts).toEqual({ "url://b": 1, "url://dup": 2 });
    expect(
      addedByById(
        projectRadioQueue(withoutPositions(mixedQueue, [6]), counts).tracks,
      ),
    ).toEqual({
      "user-a": "user",
      "radio-b": "radio",
      "dup-user": "user",
      "user-c": "user",
      "dup-radio-1": "radio",
      "dup-radio-2": "radio",
    });
  });

  it("leaves counts unchanged for empty positions", () => {
    const counts = removeRadioTracksAtPositions(mixedQueue, mixedCounts, []);

    expect(counts).toEqual({ "url://b": 1, "url://dup": 2, "url://d": 1 });
    expect(addedByById(projectRadioQueue(mixedQueue, counts).tracks)).toEqual({
      "user-a": "user",
      "radio-b": "radio",
      "dup-user": "user",
      "user-c": "user",
      "dup-radio-1": "radio",
      "radio-d": "radio",
      "dup-radio-2": "radio",
    });
  });

  it("does not mutate the input counts or positions", () => {
    const positions: readonly number[] = [2, 7, 5];

    removeRadioTracksAtPositions(mixedQueue, mixedCounts, positions);

    expect(positions).toEqual([2, 7, 5]);
    expect(mixedCounts).toEqual({ "url://b": 1, "url://dup": 2, "url://d": 1 });
  });
});

describe("clampRadioUrlCounts", () => {
  it("reduces a count that exceeds the occurrences in the queue", () => {
    expect(
      clampRadioUrlCounts(duplicateQueue, { "url://dup": 5, "url://other": 3 }),
    ).toEqual({ "url://dup": 2, "url://other": 1 });
  });

  it("drops URLs that are no longer in the queue", () => {
    expect(
      clampRadioUrlCounts(interleavedQueue, { "url://gone": 2, "url://b": 1 }),
    ).toEqual({ "url://b": 1 });
  });

  it("leaves consistent counts untouched", () => {
    expect(
      clampRadioUrlCounts(duplicateQueue, { "url://dup": 1, "url://tail": 1 }),
    ).toEqual({ "url://dup": 1, "url://tail": 1 });
  });

  it("drops everything for an empty queue", () => {
    expect(clampRadioUrlCounts([], { "url://a": 1 })).toEqual({});
  });
});

describe("getUpcomingRadioTrackIndexes", () => {
  const playingQueue: readonly QueueTrack[] = [
    makeTrack({ id: "history-radio", position: 1, url: "url://h" }),
    makeTrack({ id: "history-user", position: 2, url: "url://hu" }),
    makeTrack({
      id: "current-radio",
      position: 3,
      url: "url://cur",
      isCurrent: true,
    }),
    makeTrack({ id: "upcoming-radio-1", position: 4, url: "url://u1" }),
    makeTrack({ id: "upcoming-user", position: 5, url: "url://uu" }),
    makeTrack({ id: "upcoming-radio-2", position: 6, url: "url://u2" }),
  ];
  const playingCounts: RadioUrlCounts = {
    "url://h": 1,
    "url://cur": 1,
    "url://u1": 1,
    "url://u2": 1,
  };

  it("returns only radio tracks after the current one, descending and 0-based", () => {
    expect(getUpcomingRadioTrackIndexes(playingQueue, playingCounts)).toEqual([
      5, 3,
    ]);
  });

  it("returns all radio indexes when there is no current track", () => {
    const withoutCurrent = playingQueue.map((track) => ({
      ...track,
      isCurrent: false,
    }));

    expect(getUpcomingRadioTrackIndexes(withoutCurrent, playingCounts)).toEqual(
      [5, 3, 2, 0],
    );
  });

  it("excludes the user occurrence of a duplicated URL", () => {
    const queue: readonly QueueTrack[] = [
      makeTrack({
        id: "current",
        position: 1,
        url: "url://c",
        isCurrent: true,
      }),
      makeTrack({ id: "dup-user", position: 2, url: "url://dup" }),
      makeTrack({ id: "dup-radio", position: 3, url: "url://dup" }),
    ];

    expect(getUpcomingRadioTrackIndexes(queue, { "url://dup": 1 })).toEqual([
      2,
    ]);
  });

  it("returns nothing when no radio track is upcoming", () => {
    expect(
      getUpcomingRadioTrackIndexes(playingQueue, { "url://h": 1 }),
    ).toEqual([]);
  });
});
