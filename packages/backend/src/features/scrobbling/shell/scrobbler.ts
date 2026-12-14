import { loadConfig } from "../../../infrastructure/config/index.js";
import { activeListenBrainzCredentials } from "../../users/shell/credentials.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import type { LmsPlayerStatus } from "../../../infrastructure/websocket/handlers.js";
import {
  isScrobblingActive,
  shouldScrobble,
} from "../core/scrobble-decider.js";

type ScrobbleState = {
  readonly trackId: string;
  readonly artist: string;
  readonly title: string;
  readonly duration: number;
  readonly startedAt: number;
  readonly nowPlayingSent: boolean;
  readonly scrobbled: boolean;
};

export const createScrobbler = (
  discoveryClient: DiscoveryClient,
  getActiveListenerId: () => string | undefined,
): {
  readonly onStatusUpdate: (
    previousStatus: LmsPlayerStatus | null,
    currentStatus: LmsPlayerStatus,
  ) => Promise<void>;
} => {
  // Mutable ref cell — immutable-data rule disabled for this file (see eslint.config.js)
  const stateRef = { current: null as ScrobbleState | null };

  const onStatusUpdate = async (
    _previousStatus: LmsPlayerStatus | null,
    currentStatus: LmsPlayerStatus,
  ): Promise<void> => {
    const configResult = loadConfig();
    if (!configResult.ok) {
      return;
    }
    const config = configResult.value;
    const { token } = activeListenBrainzCredentials(
      config,
      getActiveListenerId(),
    );
    if (
      token === undefined ||
      !isScrobblingActive({
        scrobblingEnabled: config.scrobblingEnabled,
        listenBrainzToken: token,
      })
    ) {
      return;
    }

    const track = currentStatus.currentTrack;
    if (currentStatus.mode !== "play" || track === undefined) {
      return;
    }

    const state = stateRef.current;
    const trackChanged = state === null || state.trackId !== track.id;

    if (trackChanged) {
      stateRef.current = {
        trackId: track.id,
        artist: track.artist,
        title: track.title,
        duration: track.duration ?? 0,
        startedAt: Math.floor(Date.now() / 1000),
        nowPlayingSent: false,
        scrobbled: false,
      };
    }

    const s = stateRef.current;
    if (s === null) {
      return;
    }

    if (!s.nowPlayingSent) {
      stateRef.current = { ...s, nowPlayingSent: true };
      void discoveryClient
        .nowPlaying(token, {
          artist: s.artist,
          track: s.title,
          duration: s.duration > 0 ? s.duration : undefined,
        })
        .catch(() => undefined);
    }

    if (!s.scrobbled) {
      const elapsed = currentStatus.time;
      if (
        shouldScrobble({ elapsedSeconds: elapsed, durationSeconds: s.duration })
      ) {
        const updated = stateRef.current;
        if (updated !== null) {
          stateRef.current = { ...updated, scrobbled: true };
        }
        void discoveryClient
          .scrobble(token, {
            artist: s.artist,
            track: s.title,
            timestamp: s.startedAt,
            duration: s.duration > 0 ? s.duration : undefined,
          })
          .catch(() => undefined);
      }
    }
  };

  return { onStatusUpdate };
};
