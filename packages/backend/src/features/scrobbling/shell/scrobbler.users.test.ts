import { beforeEach, describe, expect, it, vi } from "vitest";
import { ok } from "@signalform/shared";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import type { AppConfig } from "../../../infrastructure/config/index.js";
import type { LmsPlayerStatus } from "../../../infrastructure/websocket/handlers.js";
import { createScrobbler } from "./scrobbler.js";

vi.mock("../../../infrastructure/config/index.js", () => ({
  loadConfig: vi.fn(),
}));

import { loadConfig } from "../../../infrastructure/config/index.js";

const baseConfig: AppConfig = {
  lmsHost: "localhost",
  lmsPort: 9000,
  playerId: "00:00:00:00:00:00",
  fanartApiKey: "",
  language: "en",
  personalRadioEnabled: false,
  scrobblingEnabled: true,
  listenBrainzUsername: "global-lb",
  listenBrainzToken: "global-token",
  personalRadioDiscovery: 50,
};

const alice = {
  id: "u-alice",
  name: "Alice",
  listenBrainzUsername: "alice-lb",
  listenBrainzToken: "alice-token",
};
const bob = {
  id: "u-bob",
  name: "Bob",
  listenBrainzUsername: "bob-lb",
  listenBrainzToken: "bob-token",
};
const inna = { id: "u-inna", name: "Inna" };

const track = {
  id: "t1",
  title: "Roads",
  artist: "Portishead",
  album: "Dummy",
  duration: 300,
  sources: [],
};

const status: LmsPlayerStatus = {
  playerId: "00:00:00:00:00:00",
  mode: "play",
  playerConnected: true,
  currentTrack: track,
  volume: 80,
  time: 200,
};

const createClient = (): DiscoveryClient => ({
  getSimilarTracks: vi.fn(),
  getSimilarArtists: vi.fn(),
  getArtistInfo: vi.fn(),
  getAlbumInfo: vi.fn(),
  getArtistTopTracks: vi.fn(),
  getArtistTopAlbums: vi.fn(),
  getTagTopTracks: vi.fn(),
  searchTags: vi.fn(),
  getUserTopArtists: vi.fn(),
  getUserTopTracks: vi.fn(),
  getUserLovedTracks: vi.fn(),
  getUserRecentTracks: vi.fn(),
  getRecommendedTracks: vi.fn(),
  nowPlaying: vi.fn().mockResolvedValue(ok(undefined)),
  scrobble: vi.fn().mockResolvedValue(ok(undefined)),
  love: vi.fn(),
  unlove: vi.fn(),
});

const tokensUsed = (client: DiscoveryClient): readonly unknown[] => [
  ...vi.mocked(client.nowPlaying).mock.calls.map((call) => call[0]),
  ...vi.mocked(client.scrobble).mock.calls.map((call) => call[0]),
];

const run = async (
  config: AppConfig,
  activeId: string | undefined,
): Promise<DiscoveryClient> => {
  vi.mocked(loadConfig).mockReturnValue(ok(config));
  const client = createClient();
  const { onStatusUpdate } = createScrobbler(client, () => activeId);
  await onStatusUpdate(null, status);
  await Promise.resolve();
  return client;
};

describe("createScrobbler with user profiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("scrobbles with the active listener's own token, never another user's or the global one", async () => {
    const client = await run({ ...baseConfig, users: [alice, bob] }, "u-bob");

    expect(tokensUsed(client)).toEqual(["bob-token", "bob-token"]);
  });

  it("follows the active listener when it switches between users", async () => {
    const config = { ...baseConfig, users: [alice, bob] };
    vi.mocked(loadConfig).mockReturnValue(ok(config));
    const client = createClient();
    let activeId = "u-alice";
    const { onStatusUpdate } = createScrobbler(client, () => activeId);

    await onStatusUpdate(null, status);
    activeId = "u-bob";
    await onStatusUpdate(null, {
      ...status,
      currentTrack: { ...track, id: "t2" },
    });
    await Promise.resolve();

    expect(vi.mocked(client.scrobble).mock.calls.map((c) => c[0])).toEqual([
      "alice-token",
      "bob-token",
    ]);
  });

  it("does not scrobble for an active listener without own credentials among two users", async () => {
    const client = await run({ ...baseConfig, users: [alice, inna] }, "u-inna");

    expect(client.nowPlaying).not.toHaveBeenCalled();
    expect(client.scrobble).not.toHaveBeenCalled();
  });

  it("uses the global token on a single-user install without own credentials", async () => {
    const client = await run({ ...baseConfig, users: [inna] }, undefined);

    expect(tokensUsed(client)).toEqual(["global-token", "global-token"]);
  });

  it("does not scrobble among two users when no listener has claimed playback", async () => {
    const client = await run({ ...baseConfig, users: [alice, bob] }, undefined);

    expect(client.nowPlaying).not.toHaveBeenCalled();
    expect(client.scrobble).not.toHaveBeenCalled();
  });

  it("does not scrobble among two users when the active listener was deleted", async () => {
    const client = await run({ ...baseConfig, users: [alice, bob] }, "u-gone");

    expect(client.nowPlaying).not.toHaveBeenCalled();
    expect(client.scrobble).not.toHaveBeenCalled();
  });

  it("uses the only profile's own token when no listener has claimed playback", async () => {
    const client = await run({ ...baseConfig, users: [bob] }, undefined);

    expect(tokensUsed(client)).toEqual(["bob-token", "bob-token"]);
  });

  it("uses the only profile's own token when the active listener was deleted", async () => {
    const client = await run({ ...baseConfig, users: [bob] }, "u-gone");

    expect(tokensUsed(client)).toEqual(["bob-token", "bob-token"]);
  });
});
