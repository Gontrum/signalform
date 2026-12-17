import fastify from "fastify";
import { Server } from "socket.io";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type Mock,
} from "vitest";
import { err, ok, type Result } from "@signalform/shared";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "@signalform/shared";
import { startStatusPolling } from "./status-poller.js";
import type { TypedSocketIOServer } from "./server.js";
import {
  resetRadioRuntimeState,
  setRadioModeEnabledState,
  setSuppressedQueueEnd,
} from "../../features/radio-mode/shell/radio-state.js";
import type {
  LmsError,
  PlayerStatus,
} from "../../adapters/lms-client/index.js";

// Real backoff waits 5 s after a failed poll.
vi.mock("./poll-backoff.js", () => ({
  nextPollDelayMs: (intervalMs: number): number => intervalMs,
}));

const POLL_INTERVAL_MS = 1;
const NOW = 1_800_000_000_000;
const TRACK_DURATION = 200;

type StatusResult = Result<PlayerStatus, LmsError>;

const makeMockIo = (): TypedSocketIOServer => {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>();
  const roomEmitter = io.to("test-room");
  vi.spyOn(roomEmitter, "emit").mockReturnValue(true);
  vi.spyOn(io, "to").mockReturnValue(roomEmitter);
  return io;
};

const status = (
  trackId: string,
  previewLength: number,
  overrides: Partial<PlayerStatus> = {},
): StatusResult =>
  ok({
    mode: "play",
    playerConnected: true,
    time: 10,
    duration: TRACK_DURATION,
    volume: 50,
    currentTrack: {
      id: trackId,
      title: `title of ${trackId}`,
      artist: "Miles Davis",
      album: "Kind of Blue",
      url: "tidal://track/1",
      source: "tidal",
      type: "track",
    },
    queuePreview: Array.from({ length: previewLength }, (_, index) => ({
      id: `next-${index}`,
      title: `Next ${index}`,
      artist: "Bill Evans",
    })),
    shuffle: "off",
    repeat: "off",
    ...overrides,
  });

const times = (count: number, result: StatusResult): readonly StatusResult[] =>
  Array.from({ length: count }, () => result);

type OnQueueEnd = (artist: string, title: string) => Promise<void>;
type NextTrack = Parameters<typeof startStatusPolling>[1]["nextTrack"];

type RunningPoller = {
  readonly nextTrack: Mock<NextTrack>;
  readonly onQueueEnd: Mock<OnQueueEnd>;
  readonly stop: () => void;
  readonly waitForFurtherPolls: (count: number) => Promise<void>;
  /** Plays the sequence once, then keeps answering with its last entry. */
  readonly play: (responses: readonly StatusResult[]) => Promise<void>;
  readonly radioEvents: () => readonly string[];
};

const startPoller = (initial: StatusResult): RunningPoller => {
  const getStatus = vi
    .fn<() => Promise<StatusResult>>()
    .mockResolvedValue(initial);
  const nextTrack = vi.fn<NextTrack>().mockResolvedValue({ ok: true });
  const onQueueEnd = vi.fn<OnQueueEnd>().mockResolvedValue(undefined);
  const app = fastify({ logger: false });
  const infoSpy = vi.spyOn(app.log, "info");

  const waitForFurtherPolls = async (count: number): Promise<void> => {
    const target = getStatus.mock.calls.length + count;
    await vi.waitFor(() => {
      expect(getStatus.mock.calls.length).toBeGreaterThanOrEqual(target);
    });
  };

  const stop = startStatusPolling(
    makeMockIo(),
    {
      getStatus,
      getQueue: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      nextTrack,
      resume: vi.fn().mockResolvedValue({ ok: true }),
      pingServer: vi.fn().mockResolvedValue({ ok: false }),
    },
    app,
    "player-1",
    POLL_INTERVAL_MS,
    onQueueEnd,
  );

  return {
    nextTrack,
    onQueueEnd,
    stop,
    waitForFurtherPolls,
    play: async (responses: readonly StatusResult[]): Promise<void> => {
      responses.forEach((response) =>
        getStatus.mockResolvedValueOnce(response),
      );
      getStatus.mockResolvedValue(responses.at(-1) ?? initial);
      await waitForFurtherPolls(responses.length + 12);
    },
    radioEvents: (): readonly string[] =>
      infoSpy.mock.calls
        .map((call): unknown => call[0])
        .flatMap((fields) =>
          typeof fields === "object" &&
          fields !== null &&
          "event" in fields &&
          typeof fields.event === "string" &&
          fields.event.startsWith("radio.")
            ? [fields.event]
            : [],
        ),
  };
};

const FULL_QUEUE = status("track-a", 3);

describe("startStatusPolling - proactive trigger while the queue is low", () => {
  beforeEach(() => {
    resetRadioRuntimeState();
    vi.spyOn(Date, "now").mockReturnValue(NOW);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetRadioRuntimeState();
  });

  test("fires for a single-track queue while that track is still playing", async () => {
    const poller = startPoller(status("track-a", 0));

    await poller.waitForFurtherPolls(15);
    poller.stop();

    expect(poller.onQueueEnd.mock.calls).toEqual([
      ["Miles Davis", "title of track-a"],
    ]);
    expect(poller.radioEvents()).toEqual([
      "radio.queue_end_triggered_proactive",
    ]);
  });

  test("fires with two tracks left, seeded by the playing one", async () => {
    const poller = startPoller(FULL_QUEUE);
    await poller.waitForFurtherPolls(10);
    expect(poller.onQueueEnd).not.toHaveBeenCalled();

    await poller.play([status("track-b", 2)]);
    poller.stop();

    expect(poller.onQueueEnd.mock.calls).toEqual([
      ["Miles Davis", "title of track-b"],
    ]);
  });

  test("does not fire while tracks are being added one by one", async () => {
    const poller = startPoller(FULL_QUEUE);

    await poller.play([
      ...times(4, status("track-b", 0)),
      ...times(4, status("track-b", 1)),
      ...times(4, status("track-b", 2)),
      status("track-b", 3),
    ]);
    poller.stop();

    expect(poller.onQueueEnd).not.toHaveBeenCalled();
  });

  test("retries an attempt that added nothing after 30 seconds", async () => {
    const poller = startPoller(status("track-a", 0));
    await poller.waitForFurtherPolls(15);
    expect(poller.onQueueEnd).toHaveBeenCalledTimes(1);

    vi.mocked(Date.now).mockReturnValue(NOW + 29_999);
    await poller.waitForFurtherPolls(10);
    expect(poller.onQueueEnd).toHaveBeenCalledTimes(1);

    vi.mocked(Date.now).mockReturnValue(NOW + 30_000);
    await poller.waitForFurtherPolls(10);
    poller.stop();
    expect(poller.onQueueEnd).toHaveBeenCalledTimes(2);
  });

  test("fires again without waiting once the queue was refilled in between", async () => {
    const poller = startPoller(status("track-a", 0));
    await poller.waitForFurtherPolls(15);

    await poller.play([FULL_QUEUE, status("track-b", 2)]);
    poller.stop();

    expect(poller.onQueueEnd.mock.calls).toEqual([
      ["Miles Davis", "title of track-a"],
      ["Miles Davis", "title of track-b"],
    ]);
  });

  test("failed polls do not shorten the retry interval", async () => {
    const poller = startPoller(status("track-a", 0));
    await poller.waitForFurtherPolls(15);

    await poller.play([
      ...times(2, err({ type: "NetworkError", message: "ECONNREFUSED" })),
      status("track-a", 0),
    ]);
    poller.stop();

    expect(poller.onQueueEnd).toHaveBeenCalledTimes(1);
  });

  test("a stall recovery does not shorten the retry interval", async () => {
    const poller = startPoller(status("track-a", 1));
    await poller.waitForFurtherPolls(15);

    await poller.play([
      ...times(5, status("track-a", 1, { time: TRACK_DURATION })),
      status("track-b", 0),
    ]);
    poller.stop();

    expect(poller.nextTrack).toHaveBeenCalledTimes(1);
    expect(poller.onQueueEnd).toHaveBeenCalledTimes(1);
  });

  test("the stop trigger fires regardless of the retry interval", async () => {
    const poller = startPoller(status("track-a", 0));
    await poller.waitForFurtherPolls(15);

    await poller.play([status("track-a", 0, { mode: "stop" })]);
    poller.stop();

    expect(poller.radioEvents()).toEqual([
      "radio.queue_end_triggered_proactive",
      "radio.queue_end_triggered_stop",
    ]);
    expect(poller.onQueueEnd).toHaveBeenCalledTimes(2);
  });

  test("stays silent while radio is disabled and fires promptly once enabled", async () => {
    setRadioModeEnabledState(false);
    const poller = startPoller(status("track-a", 0));

    await poller.waitForFurtherPolls(15);
    expect(poller.onQueueEnd).not.toHaveBeenCalled();
    expect(poller.radioEvents()).toEqual([]);

    setRadioModeEnabledState(true);
    await poller.waitForFurtherPolls(3);
    poller.stop();
    expect(poller.onQueueEnd).toHaveBeenCalledTimes(1);
  });

  test("stays suppressed after a queue clear for as long as the track plays, logging once", async () => {
    const poller = startPoller(FULL_QUEUE);
    await poller.waitForFurtherPolls(3);
    setSuppressedQueueEnd({
      trackId: "track-a",
      artist: "Miles Davis",
      title: "title of track-a",
    });

    await poller.play([status("track-a", 0)]);
    vi.mocked(Date.now).mockReturnValue(NOW + 60_000);
    await poller.play([
      ...times(3, status("track-a", 0, { mode: "pause" })),
      status("track-a", 0),
    ]);
    expect(poller.onQueueEnd).not.toHaveBeenCalled();
    expect(poller.radioEvents()).toEqual([
      "radio.queue_end_trigger_suppressed_proactive",
    ]);

    await poller.play([status("track-b", 0)]);
    poller.stop();
    expect(poller.onQueueEnd.mock.calls).toEqual([
      ["Miles Davis", "title of track-b"],
    ]);
  });
});
