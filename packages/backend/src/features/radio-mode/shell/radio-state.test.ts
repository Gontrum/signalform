import { beforeEach, describe, expect, it } from "vitest";
import type { QueueTrack } from "@signalform/shared";
import {
  acquireRadioProcessing,
  annotateRadioQueueTracks,
  clearRadioModeContexts,
  clearRadioQueueRuntimeState,
  getRadioQueueState,
  incrementGenreRadioPage,
  incrementPersonalRadioCycle,
  clampRadioUrlsToQueue,
  recordQueueRemovals,
  recordQueueReplaced,
  recordRadioUrls,
  releaseRadioProcessing,
  resetRadioRuntimeState,
  setGenreRadioContext,
  setLovedRadioContext,
  setPersonalRadioContext,
  setRadioModeEnabledState,
  setRadioRecentArtists,
  setRequestedRadioModeEnabledState,
  setSuppressedQueueEnd,
} from "./radio-state.js";

const makeQueueTrack = (overrides: Partial<QueueTrack>): QueueTrack => ({
  id: "track-1",
  position: 1,
  title: "Two of Hearts",
  artist: "Stacey Q",
  album: "Better Than Heaven",
  duration: 240,
  isCurrent: false,
  source: "tidal",
  ...overrides,
});

const addedByTrackId = (
  tracks: readonly QueueTrack[],
): Readonly<Record<string, QueueTrack["addedBy"]>> =>
  Object.fromEntries(tracks.map((track) => [track.id, track.addedBy]));

const mixedQueue: readonly QueueTrack[] = [
  makeQueueTrack({ id: "radio-a", position: 1, url: "tidal://a.flc" }),
  makeQueueTrack({ id: "user-b", position: 2, url: "tidal://b.flc" }),
  makeQueueTrack({ id: "radio-c", position: 3, url: "tidal://c.flc" }),
  makeQueueTrack({ id: "user-d", position: 4, url: "tidal://d.flc" }),
];

describe("radio-state", () => {
  beforeEach(() => {
    resetRadioRuntimeState();
  });

  it("marks recorded URLs as radio even when interleaved with user tracks", () => {
    recordRadioUrls(["tidal://c.flc", "tidal://a.flc"]);

    const projection = annotateRadioQueueTracks(mixedQueue);

    expect(addedByTrackId(projection.tracks)).toEqual({
      "radio-a": "radio",
      "user-b": "user",
      "radio-c": "radio",
      "user-d": "user",
    });
    expect(projection.radioBoundaryIndex).toBe(0);
    expect(projection.radioModeActive).toBe(true);
  });

  it("marks nothing as radio when no URL was recorded", () => {
    const projection = annotateRadioQueueTracks(mixedQueue);

    expect(addedByTrackId(projection.tracks)).toEqual({
      "radio-a": "user",
      "user-b": "user",
      "radio-c": "user",
      "user-d": "user",
    });
    expect(projection.radioBoundaryIndex).toBeNull();
  });

  it("does not forget radio tracks when a read sees an empty queue in between", () => {
    recordRadioUrls(["tidal://a.flc", "tidal://c.flc"]);

    expect(annotateRadioQueueTracks([]).tracks).toEqual([]);
    const projection = annotateRadioQueueTracks(mixedQueue);

    expect(addedByTrackId(projection.tracks)).toEqual({
      "radio-a": "radio",
      "user-b": "user",
      "radio-c": "radio",
      "user-d": "user",
    });
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      "tidal://a.flc": 1,
      "tidal://c.flc": 1,
    });
  });

  it("keeps a track radio when its title and artist change but its URL does not", () => {
    recordRadioUrls(["tidal://c.flc"]);
    annotateRadioQueueTracks(mixedQueue);

    const projection = annotateRadioQueueTracks(
      mixedQueue.map((track) => ({
        ...track,
        title: `${track.title} (Remastered)`,
        artist: "Unknown Artist",
      })),
    );

    expect(addedByTrackId(projection.tracks)).toEqual({
      "radio-a": "user",
      "user-b": "user",
      "radio-c": "radio",
      "user-d": "user",
    });
  });

  it("marks only the later occurrence when a radio track duplicates an earlier user track", () => {
    recordRadioUrls(["tidal://dup.flc"]);

    const projection = annotateRadioQueueTracks([
      makeQueueTrack({ id: "user-dup", position: 1, url: "tidal://dup.flc" }),
      makeQueueTrack({ id: "user-x", position: 2, url: "tidal://x.flc" }),
      makeQueueTrack({ id: "radio-dup", position: 3, url: "tidal://dup.flc" }),
    ]);

    expect(addedByTrackId(projection.tracks)).toEqual({
      "user-dup": "user",
      "user-x": "user",
      "radio-dup": "radio",
    });
    expect(projection.radioBoundaryIndex).toBe(2);
  });

  it("reports radioModeActive false when radio mode is disabled", () => {
    setRadioModeEnabledState(false);

    expect(annotateRadioQueueTracks(mixedQueue).radioModeActive).toBe(false);
  });

  describe("clampRadioUrlsToQueue", () => {
    const withoutPosition = (position: number): readonly QueueTrack[] =>
      mixedQueue
        .filter((track) => track.position !== position)
        .map((track, index) => ({ ...track, position: index + 1 }));

    it("clamps the counts to the queue it is given", () => {
      recordRadioUrls(["tidal://a.flc", "tidal://c.flc"]);

      const projection = clampRadioUrlsToQueue(withoutPosition(3));

      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://a.flc": 1,
      });
      expect(addedByTrackId(projection.tracks)).toEqual({
        "radio-a": "radio",
        "user-b": "user",
        "user-d": "user",
      });
    });
  });

  describe("recordQueueRemovals", () => {
    it("forgets exactly the removed radio tracks, whatever order the positions arrive in", () => {
      recordRadioUrls(["tidal://a.flc", "tidal://c.flc"]);

      recordQueueRemovals(mixedQueue, [2, 3]);

      expect(getRadioQueueState().radioUrlCounts).toEqual({
        "tidal://a.flc": 1,
      });
    });

    it("forgets both radio occurrences of one URL and leaves the user occurrence unmarked", () => {
      const queue = [
        makeQueueTrack({ id: "user-dup", position: 1, url: "tidal://dup.flc" }),
        makeQueueTrack({
          id: "radio-dup-1",
          position: 2,
          url: "tidal://dup.flc",
        }),
        makeQueueTrack({ id: "user-x", position: 3, url: "tidal://x.flc" }),
        makeQueueTrack({
          id: "radio-dup-2",
          position: 4,
          url: "tidal://dup.flc",
        }),
      ];
      recordRadioUrls(["tidal://dup.flc", "tidal://dup.flc"]);

      recordQueueRemovals(queue, [2, 4]);

      expect(getRadioQueueState().radioUrlCounts).toEqual({});
      expect(
        addedByTrackId(
          annotateRadioQueueTracks([queue[0]!, { ...queue[2]!, position: 2 }])
            .tracks,
        ),
      ).toEqual({ "user-dup": "user", "user-x": "user" });
    });
  });

  describe("recordQueueReplaced", () => {
    it("clears the radio URLs and the recent artists but keeps isEnabled and the contexts", () => {
      setRadioModeEnabledState(false);
      setGenreRadioContext({ genreName: "jazz", page: 3 });
      setRadioRecentArtists(["Fleetwood Mac"]);
      recordRadioUrls(["tidal://a.flc"]);

      recordQueueReplaced();

      const state = getRadioQueueState();
      expect(state.radioUrlCounts).toEqual({});
      expect(state.recentArtists).toEqual([]);
      expect(state.isEnabled).toBe(false);
      expect(state.genreRadioContext).toEqual({ genreName: "jazz", page: 3 });
      expect(
        addedByTrackId(annotateRadioQueueTracks(mixedQueue).tracks),
      ).toEqual({
        "radio-a": "user",
        "user-b": "user",
        "radio-c": "user",
        "user-d": "user",
      });
    });

    it("keeps radio mode enabled when it was enabled", () => {
      recordRadioUrls(["tidal://a.flc"]);

      recordQueueReplaced();

      expect(getRadioQueueState().isEnabled).toBe(true);
    });
  });

  it("resetRadioRuntimeState clears the radio URLs", () => {
    recordRadioUrls(["tidal://a.flc"]);

    resetRadioRuntimeState();

    expect(getRadioQueueState().radioUrlCounts).toEqual({});
  });
});

describe("genre radio context", () => {
  beforeEach(() => {
    resetRadioRuntimeState();
  });

  it("setGenreRadioContext sets genreName and page in state", () => {
    setGenreRadioContext({ genreName: "jazz", page: 1 });
    expect(getRadioQueueState().genreRadioContext).toEqual({
      genreName: "jazz",
      page: 1,
    });
  });

  it("incrementGenreRadioPage increments page by 1", () => {
    setGenreRadioContext({ genreName: "jazz", page: 2 });
    incrementGenreRadioPage();
    expect(getRadioQueueState().genreRadioContext).toEqual({
      genreName: "jazz",
      page: 3,
    });
  });

  it("incrementGenreRadioPage is a no-op when genreRadioContext is undefined", () => {
    incrementGenreRadioPage();
    expect(getRadioQueueState().genreRadioContext).toBeUndefined();
  });

  it("clearRadioQueueRuntimeState resets genreRadioContext to undefined", () => {
    setGenreRadioContext({ genreName: "jazz", page: 5 });
    clearRadioQueueRuntimeState();
    expect(getRadioQueueState().genreRadioContext).toBeUndefined();
  });

  it("resetRadioRuntimeState resets genreRadioContext to undefined", () => {
    setGenreRadioContext({ genreName: "jazz", page: 5 });
    resetRadioRuntimeState();
    expect(getRadioQueueState().genreRadioContext).toBeUndefined();
  });
});

describe("personal radio context", () => {
  beforeEach(() => {
    resetRadioRuntimeState();
  });

  it("setPersonalRadioContext sets username, seedArtists, and cycle in state", () => {
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Radiohead", "Portishead"],
      cycle: 0,
    });
    expect(getRadioQueueState().personalRadioContext).toEqual({
      username: "testuser",
      seedArtists: ["Radiohead", "Portishead"],
      cycle: 0,
    });
  });

  it("incrementPersonalRadioCycle increments cycle by 1", () => {
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Radiohead"],
      cycle: 3,
    });
    incrementPersonalRadioCycle();
    expect(getRadioQueueState().personalRadioContext).toEqual({
      username: "testuser",
      seedArtists: ["Radiohead"],
      cycle: 4,
    });
  });

  it("incrementPersonalRadioCycle is a no-op when personalRadioContext is undefined", () => {
    incrementPersonalRadioCycle();
    expect(getRadioQueueState().personalRadioContext).toBeUndefined();
  });

  it("clearRadioQueueRuntimeState resets personalRadioContext to undefined", () => {
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Massive Attack"],
      cycle: 2,
    });
    clearRadioQueueRuntimeState();
    expect(getRadioQueueState().personalRadioContext).toBeUndefined();
  });

  it("resetRadioRuntimeState resets personalRadioContext to undefined", () => {
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Portishead"],
      cycle: 1,
    });
    resetRadioRuntimeState();
    expect(getRadioQueueState().personalRadioContext).toBeUndefined();
  });

  it("setPersonalRadioContext(undefined) clears the context", () => {
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Björk"],
      cycle: 0,
    });
    setPersonalRadioContext(undefined);
    expect(getRadioQueueState().personalRadioContext).toBeUndefined();
  });
});

describe("clearing the radio mode contexts", () => {
  const setAllContexts = (): void => {
    setGenreRadioContext({ genreName: "jazz", page: 3 });
    setPersonalRadioContext({
      username: "testuser",
      seedArtists: ["Misfits"],
      cycle: 1,
    });
    setLovedRadioContext({ username: "testuser" });
  };

  beforeEach(() => {
    resetRadioRuntimeState();
  });

  it("clearRadioModeContexts clears all three contexts", () => {
    setAllContexts();

    clearRadioModeContexts();

    const state = getRadioQueueState();
    expect(state.genreRadioContext).toBeUndefined();
    expect(state.personalRadioContext).toBeUndefined();
    expect(state.lovedRadioContext).toBeUndefined();
  });

  it("clearRadioModeContexts leaves every other piece of radio state untouched", () => {
    setAllContexts();
    setRadioModeEnabledState(false);
    setRequestedRadioModeEnabledState(true);
    setRadioRecentArtists(["Fleetwood Mac", "Misfits"]);
    recordRadioUrls(["tidal://a.flc"]);
    setSuppressedQueueEnd({ trackId: "t1", artist: "A", title: "T" });

    clearRadioModeContexts();

    const state = getRadioQueueState();
    expect(state.isEnabled).toBe(false);
    expect(state.requestedEnabledState).toBe(true);
    expect(state.recentArtists).toEqual(["Fleetwood Mac", "Misfits"]);
    expect(state.radioUrlCounts).toEqual({ "tidal://a.flc": 1 });
    expect(state.suppressedQueueEnd).toEqual({
      trackId: "t1",
      artist: "A",
      title: "T",
    });
  });

  it("clearRadioQueueRuntimeState still clears contexts and queue state but keeps isEnabled", () => {
    setAllContexts();
    setRadioModeEnabledState(false);
    setRequestedRadioModeEnabledState(true);
    setRadioRecentArtists(["Fleetwood Mac"]);
    recordRadioUrls(["tidal://a.flc"]);
    setSuppressedQueueEnd({ trackId: "t1", artist: "A", title: "T" });

    clearRadioQueueRuntimeState();

    const state = getRadioQueueState();
    expect(state.genreRadioContext).toBeUndefined();
    expect(state.personalRadioContext).toBeUndefined();
    expect(state.lovedRadioContext).toBeUndefined();
    expect(state.recentArtists).toEqual([]);
    expect(state.radioUrlCounts).toEqual({});
    expect(state.suppressedQueueEnd).toBeUndefined();
    expect(state.requestedEnabledState).toBeUndefined();
    expect(state.isEnabled).toBe(false);
  });
});

describe("the processing guard", () => {
  it("stays held until every holder has released", () => {
    acquireRadioProcessing();
    acquireRadioProcessing();

    releaseRadioProcessing();
    expect(getRadioQueueState().isProcessing).toBe(true);

    releaseRadioProcessing();
    expect(getRadioQueueState().isProcessing).toBe(false);
  });

  it("ignores a release without a holder, so the next holder still takes the guard", () => {
    releaseRadioProcessing();

    acquireRadioProcessing();

    expect(getRadioQueueState().isProcessing).toBe(true);
  });
});
