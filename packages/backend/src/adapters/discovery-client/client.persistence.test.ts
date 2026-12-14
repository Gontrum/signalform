import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ok } from "@signalform/shared";
import { createFakes, RADIOHEAD_MBID } from "./test-fakes.js";

const makePaths = (): { readonly directory: string; readonly file: string } => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "signalform-discovery-"),
  );
  return {
    directory,
    file: path.join(directory, "cache.json"),
  };
};

const mbArtistKeys = (snapshot: unknown): readonly unknown[] => {
  const namespaces =
    typeof snapshot === "object" &&
    snapshot !== null &&
    "namespaces" in snapshot
      ? snapshot.namespaces
      : undefined;
  const entries =
    typeof namespaces === "object" &&
    namespaces !== null &&
    "mbArtists" in namespaces &&
    Array.isArray(namespaces.mbArtists)
      ? namespaces.mbArtists
      : undefined;
  expect(entries).toBeDefined();
  return (entries ?? []).map((entry: unknown) =>
    Array.isArray(entry) ? entry[0] : undefined,
  );
};

afterEach(() => {
  vi.useRealTimers();
});

describe("discovery persistent cache", () => {
  it("restores a name-to-MBID resolution after constructing a new client", async () => {
    vi.useFakeTimers();
    const paths = makePaths();
    try {
      const first = createFakes(
        { username: "lb-user" },
        { cacheFilePath: paths.file },
      );
      first.musicBrainz.searchArtist.mockResolvedValue(
        ok([{ mbid: RADIOHEAD_MBID, name: "Radiohead", score: 100 }]),
      );
      await first.client.getSimilarArtists("Radiohead");
      await vi.advanceTimersByTimeAsync(250);
      const persisted = fs.existsSync(paths.file);
      expect(persisted).toBe(true);

      const second = createFakes(
        { username: "lb-user" },
        { cacheFilePath: paths.file },
      );
      await second.client.getSimilarArtists("radiohead");

      expect(second.musicBrainz.searchArtist).not.toHaveBeenCalled();
      expect(second.listenBrainz.getSimilarArtists).toHaveBeenCalledWith(
        RADIOHEAD_MBID,
      );
    } finally {
      fs.rmSync(paths.directory, { recursive: true, force: true });
    }
  });

  it("keeps transient upstream failures out of the persisted artist cache", async () => {
    vi.useFakeTimers();
    const paths = makePaths();
    try {
      const fakes = createFakes(
        { username: "lb-user" },
        { cacheFilePath: paths.file },
      );
      fakes.musicBrainz.searchArtist.mockResolvedValue({
        ok: false,
        error: { type: "NetworkError", message: "offline" },
      });
      await fakes.client.getSimilarArtists("Radiohead");
      const retried = await fakes.client.getSimilarArtists("Radiohead");
      await vi.advanceTimersByTimeAsync(1000);
      expect(fakes.musicBrainz.searchArtist).toHaveBeenCalledTimes(2);
      expect(retried.ok).toBe(false);
      const parsed: unknown = JSON.parse(fs.readFileSync(paths.file, "utf8"));
      expect(mbArtistKeys(parsed)).not.toContain("radiohead");
      expect(mbArtistKeys(parsed)).toStrictEqual([]);
    } finally {
      fs.rmSync(paths.directory, { recursive: true, force: true });
    }
  });

  it("reports a corrupt cache file and starts with empty caches", async () => {
    const paths = makePaths();
    try {
      fs.writeFileSync(paths.file, "{not json", "utf8");

      const fakes = createFakes(
        { username: "lb-user" },
        { cacheFilePath: paths.file },
      );
      await fakes.client.getSimilarArtists("Radiohead");

      expect(fakes.onCacheError).toHaveBeenCalledTimes(1);
      expect(fakes.onCacheError.mock.calls[0]?.[0]).toContain(paths.file);
      expect(fakes.musicBrainz.searchArtist).toHaveBeenCalledTimes(1);
    } finally {
      fs.rmSync(paths.directory, { recursive: true, force: true });
    }
  });

  it("stays silent when the cache file does not exist yet", () => {
    const paths = makePaths();
    try {
      const fakes = createFakes(
        { username: "lb-user" },
        { cacheFilePath: paths.file },
      );

      expect(fakes.onCacheError).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(paths.directory, { recursive: true, force: true });
    }
  });

  it("reports a failed cache write", async () => {
    vi.useFakeTimers();
    const paths = makePaths();
    try {
      const blocker = path.join(paths.directory, "blocker");
      fs.writeFileSync(blocker, "", "utf8");
      const fakes = createFakes(
        { username: "lb-user" },
        { cacheFilePath: path.join(blocker, "cache.json") },
      );

      await fakes.client.getSimilarArtists("Radiohead");
      await vi.advanceTimersByTimeAsync(250);

      expect(fakes.onCacheError).toHaveBeenCalledTimes(1);
      expect(fakes.onCacheError.mock.calls[0]?.[0]).toContain(
        "Could not write discovery cache",
      );
    } finally {
      fs.rmSync(paths.directory, { recursive: true, force: true });
    }
  });
});
