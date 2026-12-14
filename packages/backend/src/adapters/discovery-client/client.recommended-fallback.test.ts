import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ok, type Result } from "@signalform/shared";
import type { HttpSourceError } from "../http-source.js";
import type { LbListen, LbTopRecording } from "../listenbrainz-client/index.js";
import { createFakes, failWith, networkError } from "./test-fakes.js";

const NOW = 1_800_000_000;

const listensFor = (artist: string, count: number): readonly LbListen[] =>
  Array.from({ length: count }, (_, index) => ({
    artist,
    track: `${artist} track ${index}`,
    listenedAt: NOW - index,
  }));

const fallbackFakes = (): ReturnType<typeof createFakes> => {
  const fakes = createFakes();
  fakes.listenBrainz.getCfRecommendations.mockResolvedValue(ok([]));
  fakes.musicBrainz.searchArtist.mockImplementation(async (name) =>
    ok([{ mbid: `mbid-${name}`, name, score: 100 }]),
  );
  return fakes;
};

describe("createDiscoveryClient getRecommendedTracks fallback", () => {
  it("uses only the five most-listened seeds and at most 20 related artists", async () => {
    const fakes = fallbackFakes();
    fakes.listenBrainz.getUserListens.mockResolvedValue(
      ok([
        ...listensFor("Seed G", 1),
        ...listensFor("Seed C", 6),
        ...listensFor("Seed A", 8),
        ...listensFor("Seed F", 2),
        ...listensFor("Seed E", 4),
        ...listensFor("Seed B", 7),
        ...listensFor("Seed H", 3),
        ...listensFor("Seed D", 5),
      ]),
    );
    fakes.listenBrainz.getSimilarArtists.mockImplementation(async (mbid) =>
      ok(
        Array.from({ length: 10 }, (_, index) => ({
          mbid: `${mbid}-similar-${index}`,
          name: `${mbid} Similar ${index}`,
          score: 100 - index,
        })),
      ),
    );

    const result = await fakes.client.getRecommendedTracks("lb-user", 10);

    expect(result.ok).toBe(true);
    expect(
      fakes.listenBrainz.getSimilarArtists.mock.calls.map(([mbid]) => mbid),
    ).toEqual([
      "mbid-Seed A",
      "mbid-Seed B",
      "mbid-Seed C",
      "mbid-Seed D",
      "mbid-Seed E",
    ]);
    expect(fakes.listenBrainz.getTopRecordingsForArtist).toHaveBeenCalledTimes(
      20,
    );
    const fetched = fakes.listenBrainz.getTopRecordingsForArtist.mock.calls.map(
      ([mbid]) => mbid,
    );
    expect(fetched).toContain("mbid-Seed E-similar-3");
    expect(fetched).not.toContain("mbid-Seed A-similar-4");
  });

  it("excludes an unresolved seed from the related artists", async () => {
    const fakes = fallbackFakes();
    fakes.musicBrainz.searchArtist.mockImplementation(async (name) =>
      name === "Unresolved Seed"
        ? ok([])
        : ok([{ mbid: `mbid-${name}`, name, score: 100 }]),
    );
    fakes.listenBrainz.getUserListens.mockResolvedValue(
      ok([...listensFor("Unresolved Seed", 2), ...listensFor("Known Seed", 3)]),
    );
    fakes.listenBrainz.getSimilarArtists.mockResolvedValue(
      ok([
        { mbid: "mbid-unresolved", name: "Unresolved Seed", score: 90 },
        { mbid: "mbid-related", name: "Related Artist", score: 80 },
      ]),
    );

    await fakes.client.getRecommendedTracks("lb-user", 10);

    expect(
      fakes.listenBrainz.getTopRecordingsForArtist.mock.calls.map(
        ([mbid]) => mbid,
      ),
    ).toEqual(["mbid-related"]);
  });
});

const HOUR_MS = 60 * 60 * 1000;

const afterMs = <T>(ms: number, value: T): Promise<T> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(value), ms);
  });

type FlightEvent = readonly ["similar" | "top", 1 | -1];

const maxInFlight = (
  events: readonly (readonly [FlightEvent])[],
  kind: FlightEvent[0],
): number =>
  events
    .filter(([[eventKind]]) => eventKind === kind)
    .reduce(
      ({ current, max }, [[, delta]]) => ({
        current: current + delta,
        max: Math.max(max, current + delta),
      }),
      { current: 0, max: 0 },
    ).max;

const never = <T>(): Promise<T> => new Promise<T>(() => undefined);

const similarTo = (
  mbid: string,
  count: number,
): readonly {
  readonly mbid: string;
  readonly name: string;
  readonly score: number;
}[] =>
  Array.from({ length: count }, (_, index) => ({
    mbid: `${mbid}-similar-${index}`,
    name: `${mbid} Similar ${index}`,
    score: 100 - index,
  }));

const recordingOf = (
  mbid: string,
  name: string,
  artist: string,
  listenCount: number,
): LbTopRecording => ({ mbid, name, artist, listenCount, userCount: 1 });

const withOneSeed = (
  fakes: ReturnType<typeof fallbackFakes>,
  similarCount: number,
): void => {
  fakes.listenBrainz.getUserListens.mockResolvedValue(
    ok(listensFor("Seed A", 3)),
  );
  fakes.listenBrainz.getSimilarArtists.mockImplementation(async (mbid) =>
    ok(similarTo(mbid, similarCount)),
  );
};

describe("createDiscoveryClient getRecommendedTracks fallback timing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs at most four lookups at once and keeps selection order when they finish out of order", async () => {
    const fakes = fallbackFakes();
    fakes.listenBrainz.getUserListens.mockResolvedValue(
      ok([
        ...listensFor("Seed E", 1),
        ...listensFor("Seed A", 5),
        ...listensFor("Seed C", 3),
        ...listensFor("Seed B", 4),
        ...listensFor("Seed D", 2),
      ]),
    );
    const flight = vi.fn<(event: FlightEvent) => void>();
    const seedDelays: Readonly<Record<string, number>> = {
      "mbid-Seed A": 50,
      "mbid-Seed B": 40,
      "mbid-Seed C": 30,
      "mbid-Seed D": 20,
      "mbid-Seed E": 10,
    };
    fakes.listenBrainz.getSimilarArtists.mockImplementation(async (mbid) => {
      flight(["similar", 1]);
      const similar = await afterMs(seedDelays[mbid] ?? 0, similarTo(mbid, 3));
      flight(["similar", -1]);
      return ok(similar);
    });
    fakes.listenBrainz.getTopRecordingsForArtist.mockImplementation(
      async (mbid) => {
        const order =
          fakes.listenBrainz.getTopRecordingsForArtist.mock.calls.length - 1;
        flight(["top", 1]);
        const recordings = await afterMs(100 - order * 5, [
          recordingOf("shared", "Shared Song", mbid, 50),
          recordingOf(`own-${mbid}`, `Own ${mbid}`, mbid, 10 + order),
        ]);
        flight(["top", -1]);
        return ok(recordings);
      },
    );

    const pending = fakes.client.getRecommendedTracks("lb-user", 3);
    await vi.advanceTimersByTimeAsync(1000);
    const result = await pending;

    expect(maxInFlight(flight.mock.calls, "similar")).toBe(4);
    expect(maxInFlight(flight.mock.calls, "top")).toBe(4);
    expect(
      fakes.listenBrainz.getTopRecordingsForArtist.mock.calls.map(
        ([mbid]) => mbid,
      ),
    ).toEqual(
      [0, 1, 2].flatMap((rank) =>
        ["A", "B", "C", "D", "E"].map(
          (seed) => `mbid-Seed ${seed}-similar-${rank}`,
        ),
      ),
    );
    expect(result).toEqual(
      ok([
        expect.objectContaining({
          name: "Shared Song",
          artist: "mbid-Seed A-similar-0",
        }),
        expect.objectContaining({
          artist: "mbid-Seed E-similar-2",
          name: "Own mbid-Seed E-similar-2",
        }),
        expect.objectContaining({
          artist: "mbid-Seed D-similar-2",
          name: "Own mbid-Seed D-similar-2",
        }),
      ]),
    );
  });

  it("returns the recordings that arrived within the 12 s budget", async () => {
    const fakes = fallbackFakes();
    withOneSeed(fakes, 3);
    fakes.listenBrainz.getTopRecordingsForArtist.mockImplementation(
      (mbid): Promise<Result<readonly LbTopRecording[], HttpSourceError>> =>
        mbid === "mbid-Seed A-similar-1"
          ? never()
          : Promise.resolve(
              ok([recordingOf(`own-${mbid}`, `Own ${mbid}`, mbid, 5)]),
            ),
    );
    const settled = vi.fn();

    const pending = fakes.client
      .getRecommendedTracks("lb-user", 10)
      .then((result) => {
        settled();
        return result;
      });
    await vi.advanceTimersByTimeAsync(11_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;

    expect(result.ok && result.value.map(({ artist }) => artist)).toEqual([
      "mbid-Seed A-similar-0",
      "mbid-Seed A-similar-2",
    ]);
  });

  it("does not cache a result cut off by the budget", async () => {
    const fakes = fallbackFakes();
    withOneSeed(fakes, 2);
    fakes.listenBrainz.getTopRecordingsForArtist.mockImplementation(
      (mbid): Promise<Result<readonly LbTopRecording[], HttpSourceError>> =>
        mbid === "mbid-Seed A-similar-1" &&
        fakes.listenBrainz.getTopRecordingsForArtist.mock.calls.length <= 2
          ? never()
          : Promise.resolve(
              ok([recordingOf(`own-${mbid}`, `Own ${mbid}`, mbid, 5)]),
            ),
    );

    const pending = fakes.client.getRecommendedTracks("lb-user", 10);
    await vi.advanceTimersByTimeAsync(12_000);
    const partial = await pending;
    const full = await fakes.client.getRecommendedTracks("lb-user", 10);

    expect(partial.ok && partial.value.map(({ artist }) => artist)).toEqual([
      "mbid-Seed A-similar-0",
    ]);
    expect(fakes.listenBrainz.getCfRecommendations).toHaveBeenCalledTimes(2);
    expect(full.ok && full.value.map(({ artist }) => artist)).toEqual([
      "mbid-Seed A-similar-0",
      "mbid-Seed A-similar-1",
    ]);
  });

  it("serves a repeat call within an hour from memory and refetches afterwards", async () => {
    const fakes = fallbackFakes();
    withOneSeed(fakes, 2);
    fakes.listenBrainz.getTopRecordingsForArtist.mockImplementation(
      async (mbid) => ok([recordingOf(`own-${mbid}`, `Own ${mbid}`, mbid, 5)]),
    );

    const first = await fakes.client.getRecommendedTracks("lb-user", 10);
    vi.advanceTimersByTime(HOUR_MS - 1);
    const second = await fakes.client.getRecommendedTracks("lb-user", 10);

    expect(second).toEqual(first);
    expect(fakes.listenBrainz.getCfRecommendations).toHaveBeenCalledTimes(1);
    expect(fakes.listenBrainz.getUserListens).toHaveBeenCalledTimes(1);
    expect(fakes.listenBrainz.getSimilarArtists).toHaveBeenCalledTimes(1);
    expect(fakes.listenBrainz.getTopRecordingsForArtist).toHaveBeenCalledTimes(
      2,
    );
    expect(fakes.musicBrainz.searchArtist).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await fakes.client.getRecommendedTracks("lb-user", 10);

    expect(fakes.listenBrainz.getCfRecommendations).toHaveBeenCalledTimes(2);
    expect(fakes.listenBrainz.getSimilarArtists).toHaveBeenCalledTimes(2);
    expect(fakes.listenBrainz.getTopRecordingsForArtist).toHaveBeenCalledTimes(
      4,
    );
  });

  it("keys the memory cache by limit", async () => {
    const fakes = fallbackFakes();
    withOneSeed(fakes, 2);
    fakes.listenBrainz.getTopRecordingsForArtist.mockImplementation(
      async (mbid) => ok([recordingOf(`own-${mbid}`, `Own ${mbid}`, mbid, 5)]),
    );

    await fakes.client.getRecommendedTracks("lb-user", 10);
    const smaller = await fakes.client.getRecommendedTracks("lb-user", 1);

    expect(fakes.listenBrainz.getCfRecommendations).toHaveBeenCalledTimes(2);
    expect(smaller.ok && smaller.value).toHaveLength(1);
  });

  it("does not cache an empty fallback result", async () => {
    const fakes = fallbackFakes();
    withOneSeed(fakes, 2);
    fakes.listenBrainz.getTopRecordingsForArtist.mockResolvedValue(ok([]));

    const first = await fakes.client.getRecommendedTracks("lb-user", 10);
    await fakes.client.getRecommendedTracks("lb-user", 10);

    expect(first).toEqual(ok([]));
    expect(fakes.listenBrainz.getCfRecommendations).toHaveBeenCalledTimes(2);
    expect(fakes.listenBrainz.getTopRecordingsForArtist).toHaveBeenCalledTimes(
      4,
    );
  });

  it("does not cache a failed fallback", async () => {
    const fakes = fallbackFakes();
    fakes.listenBrainz.getUserListens.mockImplementation(
      failWith(networkError),
    );

    const first = await fakes.client.getRecommendedTracks("lb-user", 10);
    await fakes.client.getRecommendedTracks("lb-user", 10);

    expect(first.ok).toBe(false);
    expect(fakes.listenBrainz.getCfRecommendations).toHaveBeenCalledTimes(2);
    expect(fakes.listenBrainz.getUserListens).toHaveBeenCalledTimes(2);
  });
});
