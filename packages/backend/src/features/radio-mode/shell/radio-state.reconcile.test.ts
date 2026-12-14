import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { QueueTrack } from "@signalform/shared";
import {
  annotateRadioQueueTracks,
  getRadioQueueState,
  initializeRadioRuntimeState,
  recordQueueReplaced,
  recordRadioUrls,
  resetRadioRuntimeState,
} from "./radio-state.js";

const URL_A = "tidal://a.flc";
const URL_B = "tidal://b.flc";
const URL_C = "tidal://c.flc";
const LMS_QUEUE_FETCH_CAP = 999;

const userUrls = (count: number): readonly string[] =>
  Array.from({ length: count }, (_, index) => `tidal://user-${index}.flc`);

const queueOf = (urls: readonly string[]): readonly QueueTrack[] =>
  urls.map((url, index) => ({
    id: url,
    position: index + 1,
    title: "Title",
    artist: "Artist",
    album: "Album",
    duration: 200,
    isCurrent: index === 0,
    url,
  }));

const addedBy = (
  urls: readonly string[],
): Readonly<Record<string, QueueTrack["addedBy"]>> =>
  Object.fromEntries(
    annotateRadioQueueTracks(queueOf(urls)).tracks.map((track) => [
      track.id,
      track.addedBy,
    ]),
  );

describe("one-time reconcile of radio marks restored from disk", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "signalform-reconcile-"));
  const filePath = path.join(root, "radio-state.json");
  const persistence = { filePath, onWarning: (): void => undefined };

  const restoreCountsForAAndB = (): void => {
    initializeRadioRuntimeState(persistence);
    recordRadioUrls([URL_B, URL_A]);
    initializeRadioRuntimeState(persistence);
  };

  beforeEach(() => {
    fs.rmSync(filePath, { force: true });
  });

  afterEach(() => {
    initializeRadioRuntimeState();
    resetRadioRuntimeState();
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("drops a restored count whose URL is missing from the first non-empty snapshot", () => {
    restoreCountsForAAndB();
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      [URL_A]: 1,
      [URL_B]: 1,
    });

    expect(addedBy(["tidal://user.flc", URL_A])).toEqual({
      "tidal://user.flc": "user",
      [URL_A]: "radio",
    });

    expect(getRadioQueueState().radioUrlCounts).toEqual({ [URL_A]: 1 });
    expect(addedBy([URL_B, URL_A])).toEqual({
      [URL_B]: "user",
      [URL_A]: "radio",
    });
  });

  it("writes the reconciled counts to the state file", () => {
    restoreCountsForAAndB();

    annotateRadioQueueTracks(queueOf([URL_A]));
    initializeRadioRuntimeState(persistence);

    expect(getRadioQueueState().radioUrlCounts).toEqual({ [URL_A]: 1 });
  });

  it("neither clamps nor gives up on an empty first snapshot", () => {
    restoreCountsForAAndB();

    expect(annotateRadioQueueTracks([]).tracks).toEqual([]);
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      [URL_A]: 1,
      [URL_B]: 1,
    });

    expect(addedBy([URL_A])).toEqual({ [URL_A]: "radio" });
    expect(addedBy([URL_B, URL_A])).toEqual({
      [URL_B]: "user",
      [URL_A]: "radio",
    });
  });

  it("clamps only once: a URL absent from a later snapshot is radio again when it returns", () => {
    restoreCountsForAAndB();
    addedBy([URL_B, URL_A]);

    expect(addedBy([URL_A])).toEqual({ [URL_A]: "radio" });

    expect(addedBy([URL_B, URL_A])).toEqual({
      [URL_B]: "radio",
      [URL_A]: "radio",
    });
  });

  it("clamps against a snapshot one track short of the LMS fetch cap", () => {
    restoreCountsForAAndB();

    annotateRadioQueueTracks(
      queueOf([URL_A, ...userUrls(LMS_QUEUE_FETCH_CAP - 2)]),
    );

    expect(getRadioQueueState().radioUrlCounts).toEqual({ [URL_A]: 1 });
  });

  it("keeps waiting when the first snapshot is as long as the LMS fetch cap, then clamps against a shorter one", () => {
    restoreCountsForAAndB();

    annotateRadioQueueTracks(
      queueOf([URL_A, ...userUrls(LMS_QUEUE_FETCH_CAP - 1)]),
    );
    expect(getRadioQueueState().radioUrlCounts).toEqual({
      [URL_A]: 1,
      [URL_B]: 1,
    });

    expect(addedBy(["tidal://user.flc", URL_B])).toEqual({
      "tidal://user.flc": "user",
      [URL_B]: "radio",
    });
    expect(getRadioQueueState().radioUrlCounts).toEqual({ [URL_B]: 1 });
  });

  it("stops waiting without clamping once a radio URL is recorded: neither the new mark nor the restored ones are erased", () => {
    restoreCountsForAAndB();
    recordRadioUrls([URL_C]);

    expect(addedBy(["tidal://user.flc", URL_A])).toEqual({
      "tidal://user.flc": "user",
      [URL_A]: "radio",
    });

    expect(getRadioQueueState().radioUrlCounts).toEqual({
      [URL_A]: 1,
      [URL_B]: 1,
      [URL_C]: 1,
    });
    expect(addedBy([URL_C, URL_B, URL_A])).toEqual({
      [URL_C]: "radio",
      [URL_B]: "radio",
      [URL_A]: "radio",
    });
  });

  it("does not reconcile marks recorded after a wholesale replacement", () => {
    restoreCountsForAAndB();
    recordQueueReplaced();
    recordRadioUrls([URL_B]);

    expect(addedBy([URL_A])).toEqual({ [URL_A]: "user" });

    expect(addedBy([URL_B])).toEqual({ [URL_B]: "radio" });
  });

  it("does not reconcile when no state file is configured", () => {
    initializeRadioRuntimeState();
    recordRadioUrls([URL_B, URL_A]);

    expect(addedBy([URL_A])).toEqual({ [URL_A]: "radio" });

    expect(addedBy([URL_B, URL_A])).toEqual({
      [URL_B]: "radio",
      [URL_A]: "radio",
    });
  });

  it("does not reconcile when the configured state file does not exist yet", () => {
    initializeRadioRuntimeState(persistence);
    recordRadioUrls([URL_B, URL_A]);

    expect(addedBy([URL_A])).toEqual({ [URL_A]: "radio" });

    expect(addedBy([URL_B, URL_A])).toEqual({
      [URL_B]: "radio",
      [URL_A]: "radio",
    });
  });
});
