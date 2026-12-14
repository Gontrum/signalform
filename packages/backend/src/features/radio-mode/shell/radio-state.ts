import fs from "node:fs";
import { fromThrowable, type QueueTrack } from "@signalform/shared";
import {
  parseJsonObject,
  writeFileAtomic,
} from "../../../infrastructure/jsonFileStore.js";
import {
  parsePersistedRadioState,
  serializeRadioState,
  type PersistedRadioState,
} from "../core/persisted-state.js";
import {
  addRadioUrls,
  clampRadioUrlCounts,
  projectRadioQueue,
  removeRadioTracksAtPositions,
  type RadioUrlCounts,
} from "../core/radio-urls.js";

type RadioQueueProjection = {
  readonly tracks: readonly QueueTrack[];
  readonly radioModeActive: boolean;
  readonly radioBoundaryIndex: number | null;
};

type SuppressionStatus = {
  readonly mode: "play" | "pause" | "stop";
  readonly currentTrack?: {
    readonly id: string;
  };
  readonly queuePreview?: readonly unknown[];
};

type SuppressedQueueEnd = {
  readonly trackId: string;
  readonly artist: string;
  readonly title: string;
};

type GenreRadioContext = {
  readonly genreName: string;
  readonly page: number;
};

export type PersonalRadioContext = {
  readonly username: string;
  readonly seedArtists: readonly string[];
  readonly cycle: number;
};

export type LovedRadioContext = {
  readonly username: string;
};

type RadioQueueState = {
  readonly isEnabled: boolean;
  readonly requestedEnabledState?: boolean | undefined;
  readonly radioUrlCounts: RadioUrlCounts;
  readonly recentArtists: readonly string[];
  readonly isProcessing: boolean;
  readonly processingHolders: number;
  readonly marksGeneration: number;
  readonly marksNeedReconcile: boolean;
  readonly queueClearsInFlight: number;
  readonly suppressedQueueEnd?: SuppressedQueueEnd | undefined;
  readonly genreRadioContext: GenreRadioContext | undefined;
  readonly personalRadioContext: PersonalRadioContext | undefined;
  readonly lovedRadioContext: LovedRadioContext | undefined;
};

const INITIAL_STATE: RadioQueueState = {
  isEnabled: true,
  requestedEnabledState: undefined,
  radioUrlCounts: {},
  recentArtists: [],
  isProcessing: false,
  processingHolders: 0,
  marksGeneration: 0,
  marksNeedReconcile: false,
  queueClearsInFlight: 0,
  suppressedQueueEnd: undefined,
  genreRadioContext: undefined,
  personalRadioContext: undefined,
  lovedRadioContext: undefined,
};

type TransientRadioState = Pick<
  RadioQueueState,
  | "isProcessing"
  | "processingHolders"
  | "suppressedQueueEnd"
  | "requestedEnabledState"
  | "marksNeedReconcile"
  | "queueClearsInFlight"
>;

type RadioMarks = Pick<RadioQueueState, "radioUrlCounts" | "recentArtists">;

type RadioState = {
  readonly get: () => RadioQueueState;
  readonly update: (patch: Partial<RadioQueueState>) => void;
  readonly replaceMarks: (patch: Partial<RadioQueueState>) => void;
  readonly updateTransient: (patch: Partial<TransientRadioState>) => void;
  readonly reset: () => void;
  readonly initialize: (persistence: RadioStatePersistence | undefined) => void;
};

type RadioStatePersistence = {
  readonly filePath: string;
  readonly onWarning: (message: string) => void;
};

const toPersistedState = (state: RadioQueueState): PersistedRadioState => ({
  isEnabled: state.isEnabled,
  radioUrlCounts: state.radioUrlCounts,
  recentArtists: state.recentArtists,
  ...(state.genreRadioContext === undefined
    ? {}
    : { genreRadioContext: state.genreRadioContext }),
  ...(state.personalRadioContext === undefined
    ? {}
    : { personalRadioContext: state.personalRadioContext }),
  ...(state.lovedRadioContext === undefined
    ? {}
    : { lovedRadioContext: state.lovedRadioContext }),
});

const loadPersistedState = ({
  filePath,
  onWarning,
}: RadioStatePersistence): PersistedRadioState | undefined => {
  if (!fs.existsSync(filePath)) {
    return undefined;
  }
  const raw = fromThrowable(
    () => fs.readFileSync(filePath, "utf8"),
    (error): string => (error instanceof Error ? error.message : String(error)),
  );
  const record = raw.ok ? parseJsonObject(raw.value, "radio state file") : raw;
  const parsed = record.ok ? parsePersistedRadioState(record.value) : record;
  if (!parsed.ok) {
    onWarning(`Could not load radio state ${filePath}: ${parsed.error}`);
    return undefined;
  }
  return parsed.value;
};

// A replenish that captured an older generation must stop: its marks belong to a queue that is gone.
const supersededMarks = (
  state: RadioQueueState,
): Pick<RadioQueueState, "marksGeneration" | "marksNeedReconcile"> => ({
  marksGeneration: state.marksGeneration + 1,
  marksNeedReconcile: false,
});

const createRadioState = (): RadioState => {
  const ref = { current: INITIAL_STATE };
  const persistenceRef = {
    current: undefined as RadioStatePersistence | undefined,
  };

  const serializedRef = { current: undefined as string | undefined };

  const commit = (next: RadioQueueState): void => {
    ref.current = next;
    const persistence = persistenceRef.current;
    if (persistence === undefined) {
      return;
    }
    const serialized = serializeRadioState(toPersistedState(next));
    if (serialized === serializedRef.current) {
      return;
    }
    serializedRef.current = serialized;
    const written = writeFileAtomic(
      persistence.filePath,
      serialized,
      ".signalform-radio-state",
    );
    if (!written.ok) {
      persistence.onWarning(
        `Could not write radio state ${persistence.filePath}: ${written.error}`,
      );
    }
  };

  return {
    get: (): RadioQueueState => ref.current,
    update: (patch: Partial<RadioQueueState>): void => {
      commit({ ...ref.current, ...patch });
    },
    replaceMarks: (patch: Partial<RadioQueueState>): void => {
      commit({ ...ref.current, ...patch, ...supersededMarks(ref.current) });
    },
    updateTransient: (patch: Partial<TransientRadioState>): void => {
      ref.current = { ...ref.current, ...patch };
    },
    reset: (): void => {
      commit({ ...INITIAL_STATE, ...supersededMarks(ref.current) });
    },
    initialize: (persistence: RadioStatePersistence | undefined): void => {
      // Detached while loading, or the reset would overwrite the file it is about to read.
      persistenceRef.current = undefined;
      const restored =
        persistence === undefined ? undefined : loadPersistedState(persistence);
      ref.current = {
        ...INITIAL_STATE,
        ...restored,
        ...supersededMarks(ref.current),
        marksNeedReconcile: restored !== undefined,
      };
      serializedRef.current =
        persistence === undefined
          ? undefined
          : serializeRadioState(toPersistedState(ref.current));
      persistenceRef.current = persistence;
    },
  };
};

const radioState = createRadioState();

export const getRadioQueueState = (): RadioQueueState => radioState.get();
export const setRadioModeEnabledState = (isEnabled: boolean): void =>
  radioState.update({ isEnabled });
export const setRequestedRadioModeEnabledState = (
  requestedEnabledState: boolean | undefined,
): void => radioState.updateTransient({ requestedEnabledState });
export const isRadioModeEnabledForReplenishment = (): boolean => {
  const { isEnabled, requestedEnabledState, queueClearsInFlight } =
    getRadioQueueState();
  return queueClearsInFlight === 0 && (requestedEnabledState ?? isEnabled);
};
export const beginQueueClear = (): void =>
  radioState.updateTransient({
    queueClearsInFlight: getRadioQueueState().queueClearsInFlight + 1,
  });
export const endQueueClear = (): void =>
  radioState.updateTransient({
    queueClearsInFlight: Math.max(
      0,
      getRadioQueueState().queueClearsInFlight - 1,
    ),
  });
export const getRadioMarksGeneration = (): number =>
  getRadioQueueState().marksGeneration;
export const resetRadioRuntimeState = (): void => radioState.reset();
export const initializeRadioRuntimeState = (
  persistence?: RadioStatePersistence,
): void => radioState.initialize(persistence);
export const setRadioRecentArtists = (recentArtists: readonly string[]): void =>
  radioState.update({ recentArtists });
const setProcessingHolders = (processingHolders: number): void =>
  radioState.updateTransient({
    processingHolders,
    isProcessing: processingHolders > 0,
  });
// Invariant: every acquire is paired with exactly one release in a `finally`.
export const acquireRadioProcessing = (): void =>
  setProcessingHolders(getRadioQueueState().processingHolders + 1);
export const releaseRadioProcessing = (): void =>
  setProcessingHolders(Math.max(0, getRadioQueueState().processingHolders - 1));
export const setSuppressedQueueEnd = (
  suppression: SuppressedQueueEnd | undefined,
): void => radioState.updateTransient({ suppressedQueueEnd: suppression });

const NO_MARKS: RadioMarks = { radioUrlCounts: {}, recentArtists: [] };
const NO_CONTEXTS = {
  genreRadioContext: undefined,
  personalRadioContext: undefined,
  lovedRadioContext: undefined,
} as const;

export const getRadioMarks = (): RadioMarks => {
  const { radioUrlCounts, recentArtists } = getRadioQueueState();
  return { radioUrlCounts, recentArtists };
};
export const setRadioMarks = ({
  radioUrlCounts,
  recentArtists,
}: RadioMarks): void =>
  radioState.replaceMarks({ radioUrlCounts, recentArtists });
export const clearRadioModeContexts = (): void =>
  radioState.update(NO_CONTEXTS);
export const recordQueueReplaced = (): void => setRadioMarks(NO_MARKS);
export const clearRadioQueueRuntimeState = (
  enabled: Partial<Pick<RadioQueueState, "isEnabled">> = {},
): void =>
  radioState.replaceMarks({
    ...NO_MARKS,
    ...NO_CONTEXTS,
    ...enabled,
    suppressedQueueEnd: undefined,
    requestedEnabledState: undefined,
  });

export const setGenreRadioContext = (
  ctx: GenreRadioContext | undefined,
): void => radioState.update({ genreRadioContext: ctx });

export const incrementGenreRadioPage = (): void => {
  const ctx = getRadioQueueState().genreRadioContext;
  if (ctx !== undefined) {
    radioState.update({ genreRadioContext: { ...ctx, page: ctx.page + 1 } });
  }
};

export const setPersonalRadioContext = (
  ctx: PersonalRadioContext | undefined,
): void => radioState.update({ personalRadioContext: ctx });

export const incrementPersonalRadioCycle = (): void => {
  const ctx = getRadioQueueState().personalRadioContext;
  if (ctx !== undefined) {
    radioState.update({
      personalRadioContext: { ...ctx, cycle: ctx.cycle + 1 },
    });
  }
};

export const setLovedRadioContext = (
  ctx: LovedRadioContext | undefined,
): void => radioState.update({ lovedRadioContext: ctx });

export type { GenreRadioContext };

const matchesSuppressedQueueEnd = (
  track: {
    readonly trackId: string;
    readonly artist: string;
    readonly title: string;
  },
  suppressedQueueEnd: SuppressedQueueEnd | undefined,
): boolean =>
  suppressedQueueEnd?.trackId === track.trackId &&
  suppressedQueueEnd.artist === track.artist &&
  suppressedQueueEnd.title === track.title;

export const shouldSuppressQueueEnd = (track: {
  readonly trackId: string;
  readonly artist: string;
  readonly title: string;
}): boolean =>
  matchesSuppressedQueueEnd(track, getRadioQueueState().suppressedQueueEnd);

export const clearSuppressedQueueEnd = (): void => {
  radioState.updateTransient({ suppressedQueueEnd: undefined });
};

const shouldClearSuppressedQueueEnd = (
  previousStatus: SuppressionStatus | null,
  currentStatus: SuppressionStatus,
  suppressionTrackId: string,
): boolean => {
  const currentTrackId = currentStatus.currentTrack?.id;
  const previousTrackId = previousStatus?.currentTrack?.id;
  const currentQueuePreviewLength = currentStatus.queuePreview?.length ?? 0;
  const previousQueuePreviewLength = previousStatus?.queuePreview?.length ?? 0;
  const suppressionTrackStillActive =
    currentTrackId === suppressionTrackId ||
    previousTrackId === suppressionTrackId;
  const playbackMovedToDifferentCurrentTrack =
    currentTrackId !== undefined && currentTrackId !== suppressionTrackId;
  const newPlaybackSessionStarted =
    previousStatus?.mode === "stop" && currentStatus.mode === "play";
  const queueRegrewAfterDrain =
    previousStatus !== null &&
    previousQueuePreviewLength === 0 &&
    currentQueuePreviewLength > 0;

  return (
    queueRegrewAfterDrain ||
    playbackMovedToDifferentCurrentTrack ||
    newPlaybackSessionStarted ||
    (currentStatus.mode === "stop" && previousStatus?.mode === "stop") ||
    !suppressionTrackStillActive
  );
};

export const reconcileSuppressedQueueEnd = (
  previousStatus: SuppressionStatus | null,
  currentStatus: SuppressionStatus,
): void => {
  const suppression = getRadioQueueState().suppressedQueueEnd;
  if (
    suppression !== undefined &&
    shouldClearSuppressedQueueEnd(
      previousStatus,
      currentStatus,
      suppression.trackId,
    )
  ) {
    clearSuppressedQueueEnd();
  }
};

const clampRadioUrlCountsTo = (
  tracks: readonly QueueTrack[],
  patch: Partial<TransientRadioState> = {},
): void =>
  radioState.update({
    ...patch,
    radioUrlCounts: clampRadioUrlCounts(
      tracks,
      getRadioQueueState().radioUrlCounts,
    ),
  });

// `getQueue` asks LMS for at most this many tracks, so a snapshot of this length may be cut off.
const LMS_QUEUE_FETCH_CAP = 999;

const isCompleteNonEmptySnapshot = (tracks: readonly QueueTrack[]): boolean =>
  tracks.length > 0 && tracks.length < LMS_QUEUE_FETCH_CAP;

export const annotateRadioQueueTracks = (
  tracks: readonly QueueTrack[],
): RadioQueueProjection => {
  // Invariant: reads never mutate the marks — except this one clamp of counts restored from disk, against the first complete non-empty queue.
  if (
    getRadioQueueState().marksNeedReconcile &&
    isCompleteNonEmptySnapshot(tracks)
  ) {
    clampRadioUrlCountsTo(tracks, { marksNeedReconcile: false });
  }
  const { isEnabled, radioUrlCounts } = getRadioQueueState();
  return {
    ...projectRadioQueue(tracks, radioUrlCounts),
    radioModeActive: isEnabled,
  };
};

// Ends a pending reconcile unclamped: a snapshot fetched before this add landed must not erase its mark.
export const recordRadioUrls = (urlKeys: readonly string[]): void =>
  radioState.update({
    marksNeedReconcile: false,
    radioUrlCounts: addRadioUrls(getRadioQueueState().radioUrlCounts, urlKeys),
  });

export const recordQueueRemovals = (
  preRemovalTracks: readonly QueueTrack[],
  removedPositions: readonly number[],
): void =>
  radioState.update({
    radioUrlCounts: removeRadioTracksAtPositions(
      preRemovalTracks,
      getRadioQueueState().radioUrlCounts,
      removedPositions,
    ),
  });

export const clampRadioUrlsToQueue = (
  tracks: readonly QueueTrack[],
): RadioQueueProjection => {
  clampRadioUrlCountsTo(tracks);
  return annotateRadioQueueTracks(tracks);
};
