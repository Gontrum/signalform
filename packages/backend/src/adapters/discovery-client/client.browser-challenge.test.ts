import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { err, ok } from "@signalform/shared";
import type { HttpSourceError } from "../http-source.js";
import { createFakes, failWith, RADIOHEAD_MBID } from "./test-fakes.js";

const challenge: HttpSourceError = {
  type: "RateLimitError",
  message:
    "ListenBrainz returned an HTML page instead of JSON (browser challenge)",
};

const namespaceKeys = (raw: string, namespace: string): readonly unknown[] => {
  const snapshot: unknown = JSON.parse(raw);
  const namespaces =
    typeof snapshot === "object" &&
    snapshot !== null &&
    "namespaces" in snapshot
      ? snapshot.namespaces
      : undefined;
  const entries =
    typeof namespaces === "object" && namespaces !== null
      ? Object.entries(namespaces).find(([key]) => key === namespace)?.[1]
      : undefined;
  return Array.isArray(entries)
    ? entries.map((entry: unknown) =>
        Array.isArray(entry) ? entry[0] : undefined,
      )
    : [];
};

afterEach(() => {
  vi.useRealTimers();
});

describe("discovery client with a MetaBrainz browser challenge", () => {
  it("serves artist info from MusicBrainz details when ListenBrainz metadata is challenged", async () => {
    const { client, listenBrainz, musicBrainz, onSourceError } = createFakes();
    listenBrainz.getArtistMetadata.mockImplementation(failWith(challenge));

    const result = await client.getArtistInfo("Radiohead");

    expect(result.ok && result.value.name).toBe("Radiohead");
    expect(result.ok && result.value.mbid).toBe(RADIOHEAD_MBID);
    expect(musicBrainz.getArtistDetails).toHaveBeenCalledWith(RADIOHEAD_MBID);
    expect(onSourceError).toHaveBeenCalledWith(
      "listenbrainz",
      "getArtistInfo",
      challenge,
    );
  });

  it("asks ListenBrainz again on the next artist info request after a challenge", async () => {
    const { client, listenBrainz } = createFakes();
    listenBrainz.getArtistMetadata
      .mockImplementationOnce(failWith(challenge))
      .mockResolvedValueOnce(
        ok({ name: "Radiohead", wikidataId: "Q44190", tags: [] }),
      );

    await client.getArtistInfo("Radiohead");
    const second = await client.getArtistInfo("Radiohead");

    expect(listenBrainz.getArtistMetadata).toHaveBeenCalledTimes(2);
    expect(second.ok && second.value.name).toBe("Radiohead");
  });

  it("neither caches nor persists a challenged listen history", async () => {
    vi.useFakeTimers();
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), "signalform-challenge-"),
    );
    const file = path.join(directory, "cache.json");
    try {
      const fakes = createFakes(
        { username: "lb-user" },
        { cacheFilePath: file },
      );
      fakes.listenBrainz.getUserTopArtists.mockResolvedValue(ok([]));
      fakes.listenBrainz.getUserListens
        .mockImplementationOnce(failWith(challenge))
        .mockResolvedValueOnce(
          ok([{ artist: "Low", track: "Words", listenedAt: 1_000 }]),
        );

      const first = await fakes.client.getUserTopArtists("u", "overall");
      const second = await fakes.client.getUserTopArtists("u", "overall");
      await vi.advanceTimersByTimeAsync(1000);

      expect(first).toEqual(err(challenge));
      expect(second.ok && second.value.map((artist) => artist.name)).toEqual([
        "Low",
      ]);
      expect(fakes.listenBrainz.getUserListens).toHaveBeenCalledTimes(2);
      expect(
        namespaceKeys(fs.readFileSync(file, "utf8"), "listenCounts"),
      ).toEqual(["lb-user"]);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
