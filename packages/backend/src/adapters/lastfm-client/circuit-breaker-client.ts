/**
 * Wraps a LastFmClient with circuit breaker logic.
 * State machine: CLOSED → OPEN (after failureThreshold qualifying failures)
 *                OPEN → HALF_OPEN (after resetTimeoutMs)
 *                HALF_OPEN → CLOSED (on success) | OPEN (on failure)
 *
 * Qualifying failures (trip the circuit): NetworkError, TimeoutError, RateLimitError
 * Non-qualifying: NotFoundError, ApiError, ProRequiredError, ParseError, CircuitOpenError
 *
 * Pro-Required flag: set by any ProRequiredError, cleared only by a successful
 * read — writes (nowPlaying/scrobble/love/unlove) still succeed without Pro.
 */

import { err } from "@signalform/shared";
import type { Result } from "@signalform/shared";
import type {
  CircuitBreakerLastFmClient,
  LastFmClient,
  LastFmError,
  CircuitBreakerConfig,
  CircuitState,
} from "./types.js";

type CallKind = "read" | "write";

export const createCircuitBreakerLastFmClient = (
  inner: LastFmClient,
  config: CircuitBreakerConfig,
  onProRequired?: (message: string) => void,
): CircuitBreakerLastFmClient => {
  type CircuitBreakerState = {
    readonly circuitState: CircuitState;
    readonly failureCount: number;
    readonly resetTimer: ReturnType<typeof setTimeout> | null;
  };

  const ref = {
    current: {
      circuitState: "CLOSED" as CircuitState,
      failureCount: 0,
      resetTimer: null as ReturnType<typeof setTimeout> | null,
    } satisfies CircuitBreakerState,
  };

  const proRequiredRef = { current: false };

  const trackProRequired = <T>(
    result: Result<T, LastFmError>,
    kind: CallKind,
  ): void => {
    if (!result.ok) {
      if (result.error.type === "ProRequiredError" && !proRequiredRef.current) {
        proRequiredRef.current = true;
        onProRequired?.(result.error.message);
      }
      return;
    }
    if (kind === "read") {
      proRequiredRef.current = false;
    }
  };

  const scheduleHalfOpen = (): void => {
    if (ref.current.resetTimer !== null) {
      clearTimeout(ref.current.resetTimer);
    }
    const resetTimer = setTimeout(() => {
      ref.current = { ...ref.current, circuitState: "HALF_OPEN" };
    }, config.resetTimeoutMs);
    ref.current = { ...ref.current, resetTimer };
  };

  const isQualifyingFailure = (error: LastFmError): boolean =>
    error.type === "NetworkError" ||
    error.type === "TimeoutError" ||
    error.type === "RateLimitError";

  const recordFailure = (error: LastFmError): void => {
    if (!isQualifyingFailure(error)) {
      return;
    }
    if (ref.current.circuitState === "HALF_OPEN") {
      ref.current = { ...ref.current, circuitState: "OPEN" };
      scheduleHalfOpen();
      return;
    }
    if (ref.current.circuitState === "CLOSED") {
      const nextFailureCount = ref.current.failureCount + 1;
      ref.current = { ...ref.current, failureCount: nextFailureCount };
      if (nextFailureCount >= config.failureThreshold) {
        ref.current = { ...ref.current, circuitState: "OPEN" };
        scheduleHalfOpen();
      }
    }
  };

  const recordSuccess = (): void => {
    if (ref.current.resetTimer !== null) {
      clearTimeout(ref.current.resetTimer);
    }
    ref.current = { circuitState: "CLOSED", failureCount: 0, resetTimer: null };
  };

  const wrapCall = async <T>(
    fn: () => Promise<Result<T, LastFmError>>,
    kind: CallKind = "read",
  ): Promise<Result<T, LastFmError>> => {
    if (ref.current.circuitState === "OPEN") {
      return err({
        type: "CircuitOpenError",
        message: "Circuit breaker is open",
      });
    }
    const result = await fn();
    trackProRequired(result, kind);
    if (result.ok) {
      recordSuccess();
    } else {
      recordFailure(result.error);
    }
    return result;
  };

  return {
    getSimilarTracks: (artist, track, limit) =>
      wrapCall(() => inner.getSimilarTracks(artist, track, limit)),
    getSimilarArtists: (artist, limit) =>
      wrapCall(() => inner.getSimilarArtists(artist, limit)),
    getArtistInfo: (artist, language) =>
      wrapCall(() => inner.getArtistInfo(artist, language)),
    getAlbumInfo: (artist, album, language) =>
      wrapCall(() => inner.getAlbumInfo(artist, album, language)),
    getArtistTopTracks: (artist, limit) =>
      wrapCall(() => inner.getArtistTopTracks(artist, limit)),
    getArtistTopAlbums: (artist, limit) =>
      wrapCall(() => inner.getArtistTopAlbums(artist, limit)),
    getTagTopTracks: (tag, page, limit) =>
      wrapCall(() => inner.getTagTopTracks(tag, page, limit)),
    searchTags: (query, limit) =>
      wrapCall(() => inner.searchTags(query, limit)),
    getUserTopArtists: (username, period, limit) =>
      wrapCall(() => inner.getUserTopArtists(username, period, limit)),
    getUserTopTracks: (username, period, limit) =>
      wrapCall(() => inner.getUserTopTracks(username, period, limit)),
    getUserLovedTracks: (username, limit) =>
      wrapCall(() => inner.getUserLovedTracks(username, limit)),
    getUserRecentTracks: (username, limit) =>
      wrapCall(() => inner.getUserRecentTracks(username, limit)),
    getUserNeighbours: (username, limit) =>
      wrapCall(() => inner.getUserNeighbours(username, limit)),
    getRecommendedTracks: (sessionKey, sharedSecret, limit) =>
      wrapCall(() =>
        inner.getRecommendedTracks(sessionKey, sharedSecret, limit),
      ),
    nowPlaying: (params) => wrapCall(() => inner.nowPlaying(params), "write"),
    scrobble: (params) => wrapCall(() => inner.scrobble(params), "write"),
    love: (params) => wrapCall(() => inner.love(params), "write"),
    unlove: (params) => wrapCall(() => inner.unlove(params), "write"),
    getCircuitState: () => ref.current.circuitState,
    isProRequired: () => proRequiredRef.current,
  };
};
