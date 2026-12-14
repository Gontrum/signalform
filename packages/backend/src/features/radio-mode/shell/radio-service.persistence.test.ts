import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { Server } from "socket.io";
import { ok } from "@signalform/shared";
import type {
  ClientToServerEvents,
  QueueTrack,
  ServerToClientEvents,
} from "@signalform/shared";
import {
  createLmsClient,
  type LmsClient,
} from "../../../adapters/lms-client/index.js";
import { createFakes } from "../../../adapters/discovery-client/test-fakes.js";
import * as jsonFileStore from "../../../infrastructure/jsonFileStore.js";
import { createRadioEngine, type RadioEngine } from "./radio-service.js";
import { recordRadioStart } from "./start-pipeline.js";
import {
  annotateRadioQueueTracks,
  clearRadioQueueRuntimeState,
  acquireRadioProcessing,
  getRadioQueueState,
  releaseRadioProcessing,
  recordQueueReplaced,
  recordRadioUrls,
  setGenreRadioContext,
  setLovedRadioContext,
  setPersonalRadioContext,
  setRadioModeEnabledState,
  setRadioRecentArtists,
  setRequestedRadioModeEnabledState,
  setSuppressedQueueEnd,
} from "./radio-state.js";

type LogFn = (msg: string, meta?: Readonly<Record<string, unknown>>) => void;

const logger = {
  info: vi.fn<LogFn>(),
  warn: vi.fn<LogFn>(),
  error: vi.fn<LogFn>(),
};

const lmsClient = {
  ...createLmsClient({
    host: "localhost",
    port: 9000,
    playerId: "player-1",
    timeout: 1000,
    retryBaseDelayMs: 0,
  }),
  getQueue: vi.fn<LmsClient["getQueue"]>(),
  removeFromQueue: vi.fn<LmsClient["removeFromQueue"]>(),
};

const discoveryClient = createFakes().client;
const io = new Server<ClientToServerEvents, ServerToClientEvents>();

const createEngine = (stateFilePath?: string): RadioEngine =>
  createRadioEngine(
    lmsClient,
    discoveryClient,
    io,
    "player-1",
    logger,
    stateFilePath === undefined ? {} : { stateFilePath },
  );

const queueTrack = (id: string, position: number, url: string): QueueTrack => ({
  id,
  position,
  title: id,
  artist: "Artist",
  album: "Album",
  duration: 200,
  isCurrent: false,
  source: "tidal",
  url,
});

const mixedQueue: readonly QueueTrack[] = [
  queueTrack("user-a", 1, "tidal://a.flc"),
  queueTrack("radio-b", 2, "tidal://b.flc"),
  queueTrack("user-c", 3, "tidal://c.flc"),
  queueTrack("radio-d", 4, "tidal://d.flc"),
  queueTrack("user-e", 5, "tidal://e.flc"),
];

const addedByTrackId = (
  tracks: readonly QueueTrack[],
): Readonly<Record<string, QueueTrack["addedBy"]>> =>
  Object.fromEntries(tracks.map((track) => [track.id, track.addedBy]));

const personalContext = {
  username: "lb-user",
  seedArtists: ["Can", "Neu!"],
  cycle: 3,
};

describe("radio state persistence", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "signalform-radio-"));
  const stateDir = path.join(root, "state");
  const statePath = (): string => path.join(stateDir, "radio-state.json");

  beforeEach(() => {
    vi.clearAllMocks();
    fs.mkdirSync(stateDir);
  });

  afterEach(() => {
    createEngine();
    fs.rmSync(stateDir, { recursive: true, force: true });
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test("a new engine on the same path restores counts, artists, contexts and the enabled flag", () => {
    createEngine(statePath());
    recordRadioUrls(["tidal://d.flc", "tidal://b.flc"]);
    setRadioRecentArtists(["Can", "Faust"]);
    setPersonalRadioContext(personalContext);
    setGenreRadioContext({ genreName: "krautrock", page: 2 });
    setLovedRadioContext({ username: "lb-user" });
    setRadioModeEnabledState(false);

    expect(fs.existsSync(statePath())).toBe(true);

    createEngine(statePath());

    const restored = getRadioQueueState();
    expect(restored.isEnabled).toBe(false);
    expect(restored.radioUrlCounts).toEqual({
      "tidal://b.flc": 1,
      "tidal://d.flc": 1,
    });
    expect(restored.recentArtists).toEqual(["Can", "Faust"]);
    expect(restored.personalRadioContext).toEqual(personalContext);
    expect(restored.genreRadioContext).toEqual({
      genreName: "krautrock",
      page: 2,
    });
    expect(restored.lovedRadioContext).toEqual({ username: "lb-user" });

    const projection = annotateRadioQueueTracks(mixedQueue);
    expect(addedByTrackId(projection.tracks)).toEqual({
      "user-a": "user",
      "radio-b": "radio",
      "user-c": "user",
      "radio-d": "radio",
      "user-e": "user",
    });
    expect(projection.radioModeActive).toBe(false);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("leaves only the temp-free state file behind", () => {
    createEngine(statePath());
    recordRadioUrls(["tidal://b.flc"]);
    setRadioRecentArtists(["Can"]);

    expect(fs.readdirSync(stateDir)).toEqual(["radio-state.json"]);
  });

  test("a replaced queue is persisted as empty counts and artists", () => {
    createEngine(statePath());
    recordRadioUrls(["tidal://b.flc"]);
    setRadioRecentArtists(["Can"]);
    setPersonalRadioContext(personalContext);

    recordQueueReplaced();
    createEngine(statePath());

    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(getRadioQueueState().recentArtists).toEqual([]);
    expect(getRadioQueueState().personalRadioContext).toEqual(personalContext);
  });

  test("a cleared queue is persisted without counts, artists or contexts", () => {
    createEngine(statePath());
    recordRadioUrls(["tidal://b.flc"]);
    setRadioRecentArtists(["Can"]);
    setPersonalRadioContext(personalContext);
    setGenreRadioContext({ genreName: "krautrock", page: 0 });
    setLovedRadioContext({ username: "lb-user" });

    clearRadioQueueRuntimeState();
    createEngine(statePath());

    const restored = getRadioQueueState();
    expect(restored.radioUrlCounts).toEqual({});
    expect(restored.recentArtists).toEqual([]);
    expect(restored.personalRadioContext).toBeUndefined();
    expect(restored.genreRadioContext).toBeUndefined();
    expect(restored.lovedRadioContext).toBeUndefined();
    expect(restored.isEnabled).toBe(true);
  });

  test("disabling radio through the engine persists the disabled flag and empty counts", async () => {
    lmsClient.getQueue.mockResolvedValue(ok([]));
    const engine = createEngine(statePath());
    recordRadioUrls(["tidal://b.flc"]);

    const result = await engine.setModeEnabled(false);
    createEngine(statePath());

    expect(result.status).toBe("success");
    expect(getRadioQueueState().isEnabled).toBe(false);
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
  });

  test("transient fields are not restored", () => {
    createEngine(statePath());
    recordRadioUrls(["tidal://b.flc"]);
    acquireRadioProcessing();
    setRequestedRadioModeEnabledState(false);
    setSuppressedQueueEnd({
      trackId: "t1",
      artist: "Can",
      title: "Halleluhwah",
    });

    createEngine(statePath());

    const restored = getRadioQueueState();
    expect(restored.isProcessing).toBe(false);
    expect(restored.requestedEnabledState).toBeUndefined();
    expect(restored.suppressedQueueEnd).toBeUndefined();
    expect(restored.radioUrlCounts).toEqual({ "tidal://b.flc": 1 });
    expect(fs.readFileSync(statePath(), "utf8")).not.toMatch(
      /isProcessing|requestedEnabledState|suppressedQueueEnd/,
    );
  });

  test("a missing file starts with defaults and logs no warning", () => {
    createEngine(statePath());

    expect(getRadioQueueState().isEnabled).toBe(true);
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(logger.warn).not.toHaveBeenCalled();
    expect(fs.existsSync(statePath())).toBe(false);
  });

  test("corrupt JSON starts with defaults, warns once and keeps the engine working", () => {
    fs.writeFileSync(statePath(), "{ not json", "utf8");

    createEngine(statePath());

    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(getRadioQueueState().isEnabled).toBe(true);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(statePath()),
      { event: "radio.state_persistence_error" },
    );

    recordRadioUrls(["tidal://b.flc"]);
    createEngine(statePath());

    expect(getRadioQueueState().radioUrlCounts).toEqual({ "tidal://b.flc": 1 });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  test("a wrong version starts with defaults and warns once", () => {
    fs.writeFileSync(
      statePath(),
      JSON.stringify({
        version: 99,
        isEnabled: false,
        radioUrlCounts: { "tidal://b.flc": 2 },
        recentArtists: ["Can"],
      }),
      "utf8",
    );

    createEngine(statePath());

    expect(getRadioQueueState().isEnabled).toBe(true);
    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(getRadioQueueState().recentArtists).toEqual([]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0]?.[0]).toContain("version");
  });

  test("an unreadable state path warns once and does not prevent startup", () => {
    fs.mkdirSync(statePath());

    expect(() => createEngine(statePath())).not.toThrow();

    expect(getRadioQueueState().radioUrlCounts).toEqual({});
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  test("a failed write warns and still applies the change in memory", () => {
    const blocker = path.join(stateDir, "not-a-directory");
    fs.writeFileSync(blocker, "x", "utf8");
    createEngine(path.join(blocker, "radio-state.json"));
    expect(logger.warn).not.toHaveBeenCalled();

    expect(() => recordRadioUrls(["tidal://b.flc"])).not.toThrow();

    expect(getRadioQueueState().radioUrlCounts).toEqual({ "tidal://b.flc": 1 });
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("Could not write radio state"),
      { event: "radio.state_persistence_error" },
    );
  });

  test("without a path no file is created", () => {
    const cwdEntries = fs.readdirSync(process.cwd());
    createEngine();
    recordRadioUrls(["tidal://b.flc"]);
    setRadioRecentArtists(["Can"]);
    setPersonalRadioContext(personalContext);
    setRadioModeEnabledState(false);
    clearRadioQueueRuntimeState();

    expect(fs.readdirSync(stateDir)).toEqual([]);
    expect(fs.readdirSync(process.cwd())).toEqual(cwdEntries);
  });

  test("an engine without a path stops writing to the previous engine's file", () => {
    createEngine(statePath());
    recordRadioUrls(["tidal://b.flc"]);
    const written = fs.readFileSync(statePath(), "utf8");

    createEngine();
    recordRadioUrls(["tidal://d.flc"]);

    expect(fs.readFileSync(statePath(), "utf8")).toBe(written);
  });

  test("does not write when no persisted field changed", () => {
    createEngine(statePath());
    recordRadioUrls(["tidal://b.flc"]);
    setRadioRecentArtists(["Can"]);
    fs.writeFileSync(statePath(), "SENTINEL", "utf8");

    acquireRadioProcessing();
    releaseRadioProcessing();
    setRequestedRadioModeEnabledState(false);
    setSuppressedQueueEnd({
      trackId: "t1",
      artist: "Can",
      title: "Halleluhwah",
    });
    setRadioRecentArtists(["Can"]);
    setRadioModeEnabledState(true);
    setGenreRadioContext(undefined);

    expect(fs.readFileSync(statePath(), "utf8")).toBe("SENTINEL");

    setRadioRecentArtists(["Can", "Faust"]);

    expect(JSON.parse(fs.readFileSync(statePath(), "utf8"))).toMatchObject({
      recentArtists: ["Can", "Faust"],
      radioUrlCounts: { "tidal://b.flc": 1 },
    });
  });

  describe("file writes per state transition", () => {
    const seedEveryPersistedField = (): void => {
      recordRadioUrls(["tidal://b.flc"]);
      setRadioRecentArtists(["Can"]);
      setPersonalRadioContext(personalContext);
      setGenreRadioContext({ genreName: "krautrock", page: 2 });
      setLovedRadioContext({ username: "lb-user" });
    };

    test("clearing the queue state writes the file exactly once", () => {
      createEngine(statePath());
      seedEveryPersistedField();
      const write = vi.spyOn(jsonFileStore, "writeFileAtomic");

      clearRadioQueueRuntimeState({ isEnabled: false });

      expect(write).toHaveBeenCalledTimes(1);
      expect(JSON.parse(fs.readFileSync(statePath(), "utf8"))).toMatchObject({
        isEnabled: false,
        radioUrlCounts: {},
        recentArtists: [],
      });
      write.mockRestore();
    });

    test("a radio start writes the file exactly once", () => {
      createEngine(statePath());
      seedEveryPersistedField();
      const write = vi.spyOn(jsonFileStore, "writeFileAtomic");

      recordRadioStart(["tidal://d.flc", "tidal://e.flc"], ["Neu!", "Faust"]);

      expect(write).toHaveBeenCalledTimes(1);
      expect(JSON.parse(fs.readFileSync(statePath(), "utf8"))).toMatchObject({
        radioUrlCounts: { "tidal://d.flc": 1, "tidal://e.flc": 1 },
        recentArtists: ["Neu!", "Faust"],
      });
      write.mockRestore();
    });

    test("setting transient fields writes nothing", () => {
      createEngine(statePath());
      seedEveryPersistedField();
      const write = vi.spyOn(jsonFileStore, "writeFileAtomic");

      acquireRadioProcessing();
      setRequestedRadioModeEnabledState(false);
      setSuppressedQueueEnd({
        trackId: "t1",
        artist: "Can",
        title: "Halleluhwah",
      });

      expect(write).not.toHaveBeenCalled();
      expect(getRadioQueueState().isProcessing).toBe(true);
      write.mockRestore();
    });
  });
});
