/**
 * LMS Queue Domain Methods
 *
 * Factory function for queue-related LMS client methods:
 * getQueue, jumpToTrack, removeFromQueue, moveQueueTrack, clearQueue,
 * addToQueue, insertNext, addAlbumToQueue, addTidalAlbumToQueue,
 * insertAlbumNext, insertTidalAlbumNext.
 *
 * All methods are injected with ExecuteDeps (executeCommand, executeCommandWithRetry, config).
 */

import { ok, type Result } from "@signalform/shared";
import type { QueueTrack } from "@signalform/shared";
import { z } from "zod";
import type {
  LmsCommand,
  LmsError,
  SavedPlaylist,
  SavedPlaylistTrack,
} from "./types.js";
import {
  detectQueueSource,
  parseAudioQuality,
  parseDurationSeconds,
  validateTrackUrl,
  validateNonEmptyId,
} from "./helpers.js";
import { createLmsResultParser, type ExecuteDeps } from "./execute.js";
import {
  numericIdTrackFieldsSchema,
  audioQualityFieldsSchema,
} from "./schemas.js";

export const SAVED_PLAYLISTS_PAGE_LIMIT = 200;

export type QueueMethods = {
  readonly getQueue: () => Promise<Result<readonly QueueTrack[], LmsError>>;
  readonly jumpToTrack: (trackIndex: number) => Promise<Result<void, LmsError>>;
  readonly removeFromQueue: (
    trackIndex: number,
  ) => Promise<Result<void, LmsError>>;
  readonly moveQueueTrack: (
    fromIndex: number,
    toIndex: number,
  ) => Promise<Result<void, LmsError>>;
  readonly addToQueue: (trackUrl: string) => Promise<Result<void, LmsError>>;
  readonly insertNext: (trackUrl: string) => Promise<Result<void, LmsError>>;
  readonly addAlbumToQueue: (
    albumId: string,
  ) => Promise<Result<void, LmsError>>;
  readonly addTidalAlbumToQueue: (
    albumId: string,
  ) => Promise<Result<void, LmsError>>;
  readonly insertAlbumNext: (
    albumId: string,
  ) => Promise<Result<void, LmsError>>;
  readonly insertTidalAlbumNext: (
    albumId: string,
  ) => Promise<Result<void, LmsError>>;
  readonly clearQueue: () => Promise<Result<void, LmsError>>;
  readonly savePlaylist: (name: string) => Promise<Result<void, LmsError>>;
  readonly listSavedPlaylists: () => Promise<
    Result<readonly SavedPlaylist[], LmsError>
  >;
  readonly loadSavedPlaylist: (id: string) => Promise<Result<void, LmsError>>;
  readonly deleteSavedPlaylist: (id: string) => Promise<Result<void, LmsError>>;
  readonly renamePlaylist: (
    id: string,
    newName: string,
  ) => Promise<Result<void, LmsError>>;
  readonly getSavedPlaylistTracks: (
    id: string,
    offset: number,
    limit: number,
  ) => Promise<
    Result<
      {
        readonly tracks: readonly SavedPlaylistTrack[];
        readonly count: number;
      },
      LmsError
    >
  >;
  readonly removeSavedPlaylistTrack: (
    id: string,
    index: number,
  ) => Promise<Result<void, LmsError>>;
  readonly getPlaylistDir: () => Promise<Result<string, LmsError>>;
};

const queueTrackRawSchema = z.object({
  ...numericIdTrackFieldsSchema,
  duration: z.union([z.number(), z.string()]).optional(),
  ...audioQualityFieldsSchema,
});

const queuePayloadParser = createLmsResultParser(
  z.object({
    playlist_cur_index: z.union([z.number(), z.string()]).optional(),
    playlist_loop: z.array(queueTrackRawSchema).optional(),
  }),
);

const savedPlaylistRawSchema = z.object({
  id: z.union([z.number(), z.string()]),
  playlist: z.string(),
});

const savedPlaylistsPayloadParser = createLmsResultParser(
  z.object({
    playlists_loop: z.array(savedPlaylistRawSchema).optional(),
  }),
);

const savedPlaylistTrackRawSchema = z.object({
  title: z.string(),
  artist: z.string().optional(),
  albumartist: z.string().optional(),
  album: z.string().optional(),
  duration: z.union([z.number(), z.string()]).optional(),
});

const savedPlaylistTracksPayloadParser = createLmsResultParser(
  z.object({
    playlisttracks_loop: z.array(savedPlaylistTrackRawSchema).optional(),
    count: z.union([z.number(), z.string()]).optional(),
  }),
);

// Live probe 2026-08-05: `["pref","playlistdir","?"]` answers `{"_p2": ""}`
// with no folder configured and `{"_p2": "/music/playlists"}` with one.
const playlistDirPayloadParser = createLmsResultParser(
  z.object({
    _p2: z.union([z.string(), z.number()]).nullish(),
  }),
);

/**
 * Creates the queue domain methods bound to the provided ExecuteDeps.
 */
export const createQueueMethods = (deps: ExecuteDeps): QueueMethods => {
  const { executeCommand } = deps;

  return {
    /**
     * Get all tracks in the current queue.
     *
     * Uses LMS status command with start=0 to get ALL tracks from beginning.
     * Count=999 gets up to 999 tracks (practical limit for queue display).
     * tags: a=artist, l=album, d=duration, b=bitrate, r=samplerate, o=type, s=samplesize, u=url
     *
     * @returns Result with queue tracks or error
     */
    getQueue: async (): Promise<Result<readonly QueueTrack[], LmsError>> => {
      // Use start=0 (not "-") to get ALL tracks from beginning of queue
      // Quality tags: b=bitrate, r=samplerate, o=type, s=samplesize/bitdepth, u=url (source detection)
      const command: LmsCommand = ["status", 0, 999, "tags:a,l,d,b,r,o,s,u"];
      const result = await executeCommand(command, queuePayloadParser);

      if (!result.ok) {
        return result;
      }

      // Parse current index: undefined means nothing is playing → no track marked isCurrent
      const rawCurIndex = result.value.playlist_cur_index;
      const curIndex =
        rawCurIndex !== undefined
          ? parseInt(String(rawCurIndex), 10)
          : undefined;
      const tracks: readonly QueueTrack[] = (
        result.value.playlist_loop ?? []
      ).map((item, index) => ({
        id: String(item.id),
        position: index + 1, // 1-based position
        title: item.title,
        artist: item.artist ?? "",
        album: item.album ?? "",
        duration: Number(item.duration) || 0, // LMS returns string for Tidal tracks (e.g. "186")
        isCurrent:
          curIndex !== undefined && !isNaN(curIndex) && index === curIndex,
        url: item.url,
        source:
          item.url !== undefined ? detectQueueSource(item.url) : undefined,
        audioQuality: parseAudioQuality(item),
      }));

      return ok(tracks);
    },

    jumpToTrack: async (
      trackIndex: number,
    ): Promise<Result<void, LmsError>> => {
      const command: LmsCommand = ["playlist", "index", trackIndex];
      const result = await executeCommand(command);

      if (!result.ok) {
        return result;
      }

      return ok(undefined);
    },

    removeFromQueue: async (
      trackIndex: number,
    ): Promise<Result<void, LmsError>> => {
      const command: LmsCommand = ["playlist", "delete", trackIndex];
      const result = await executeCommand(command);

      if (!result.ok) {
        return result;
      }

      return ok(undefined);
    },

    moveQueueTrack: async (
      fromIndex: number,
      toIndex: number,
    ): Promise<Result<void, LmsError>> => {
      const command: LmsCommand = ["playlist", "move", fromIndex, toIndex];
      const result = await executeCommand(command);

      if (!result.ok) {
        return result;
      }

      return ok(undefined);
    },

    addToQueue: async (trackUrl: string): Promise<Result<void, LmsError>> => {
      const validation = validateTrackUrl(trackUrl, "ValidationError");
      if (!validation.ok) {
        return validation;
      }

      const command: LmsCommand = ["playlist", "add", validation.value];
      const result = await executeCommand(command);

      if (!result.ok) {
        return result;
      }

      return ok(undefined);
    },

    insertNext: async (trackUrl: string): Promise<Result<void, LmsError>> => {
      const validation = validateTrackUrl(trackUrl, "ValidationError");
      if (!validation.ok) {
        return validation;
      }

      const command: LmsCommand = ["playlist", "insert", validation.value];
      const result = await executeCommand(command);

      if (!result.ok) {
        return result;
      }

      return ok(undefined);
    },

    /**
     * Add a local library album to the queue without interrupting playback.
     *
     * Live probe 2026-03-17:
     * - Command: ["playlistcontrol", "cmd:add", "album_id:{albumId}"]
     * - Response: {"result":{"count":N}} where N = tracks added
     * - Does NOT clear queue or change current track (cmd:add vs cmd:load)
     *
     * @param albumId - Local LMS album ID (e.g. "92")
     * @returns Result with void or error
     */
    addAlbumToQueue: async (
      albumId: string,
    ): Promise<Result<void, LmsError>> => {
      const validation = validateNonEmptyId(albumId, "Album ID");
      if (!validation.ok) {
        return validation;
      }
      const trimmedId = validation.value;

      const result = await executeCommand([
        "playlistcontrol",
        "cmd:add",
        `album_id:${trimmedId}`,
      ]);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    /**
     * Add a Tidal album to the queue without clearing or interrupting playback.
     *
     * Uses ["tidal", "playlist", "add", "item_id:{albumId}"] — one LMS command
     * appends the full album (verified live probe 2026-09-02), replacing the
     * prior fetch-tracks-then-sequential-add flow.
     *
     * @param albumId - Tidal browse album ID (e.g. "4.0", "6.0.1.0")
     * @returns Result with void or error
     */
    addTidalAlbumToQueue: async (
      albumId: string,
    ): Promise<Result<void, LmsError>> => {
      const result = await executeCommand([
        "tidal",
        "playlist",
        "add",
        `item_id:${albumId}`,
      ]);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    insertAlbumNext: async (
      albumId: string,
    ): Promise<Result<void, LmsError>> => {
      const validation = validateNonEmptyId(albumId, "Album ID");
      if (!validation.ok) {
        return validation;
      }

      const result = await executeCommand([
        "playlistcontrol",
        "cmd:insert",
        `album_id:${validation.value}`,
      ]);
      return result.ok ? ok(undefined) : result;
    },

    insertTidalAlbumNext: async (
      albumId: string,
    ): Promise<Result<void, LmsError>> => {
      const result = await executeCommand([
        "tidal",
        "playlist",
        "insert",
        `item_id:${albumId}`,
      ]);
      return result.ok ? ok(undefined) : result;
    },

    clearQueue: async (): Promise<Result<void, LmsError>> => {
      const command: LmsCommand = ["playlist", "clear"];
      const result = await executeCommand(command);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    /**
     * Save the current now-playing queue as a named LMS playlist.
     *
     * Command: ["playlist", "save", name]
     *
     * @param name - Playlist name (validation happens in the core layer)
     * @returns Result with void or error
     */
    savePlaylist: async (name: string): Promise<Result<void, LmsError>> => {
      const command: LmsCommand = ["playlist", "save", name];
      const result = await executeCommand(command);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    /**
     * List saved LMS playlists, up to `SAVED_PLAYLISTS_PAGE_LIMIT`.
     *
     * Command: ["playlists", "0", SAVED_PLAYLISTS_PAGE_LIMIT] → playlists_loop
     * with { id, playlist }. A missing or empty loop is a valid empty result.
     *
     * @returns Result with saved playlists (id coerced to string) or error
     */
    listSavedPlaylists: async (): Promise<
      Result<readonly SavedPlaylist[], LmsError>
    > => {
      const command: LmsCommand = [
        "playlists",
        "0",
        SAVED_PLAYLISTS_PAGE_LIMIT,
      ];
      const result = await executeCommand(command, savedPlaylistsPayloadParser);
      if (!result.ok) {
        return result;
      }

      const playlists: readonly SavedPlaylist[] = (
        result.value.playlists_loop ?? []
      ).map((item) => ({
        id: String(item.id),
        name: item.playlist,
      }));

      return ok(playlists);
    },

    /**
     * Load a saved playlist into the queue, replacing the current queue.
     *
     * Command: ["playlistcontrol", "cmd:load", "playlist_id:{id}"]
     *
     * @param id - Saved playlist ID
     * @returns Result with void or error
     */
    loadSavedPlaylist: async (id: string): Promise<Result<void, LmsError>> => {
      const command: LmsCommand = [
        "playlistcontrol",
        "cmd:load",
        `playlist_id:${id}`,
      ];
      const result = await executeCommand(command);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    /**
     * Delete a saved playlist from LMS.
     *
     * Command: ["playlists", "delete", "playlist_id:{id}"]
     *
     * @param id - Saved playlist ID
     * @returns Result with void or error
     */
    deleteSavedPlaylist: async (
      id: string,
    ): Promise<Result<void, LmsError>> => {
      const command: LmsCommand = ["playlists", "delete", `playlist_id:${id}`];
      const result = await executeCommand(command);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    /**
     * Rename a saved playlist.
     *
     * Command: ["playlists", "rename", "playlist_id:{id}", "newname:{newName}"]
     *
     * @param id - Saved playlist ID
     * @param newName - New playlist name (validation happens in the core layer)
     * @returns Result with void or error
     */
    renamePlaylist: async (
      id: string,
      newName: string,
    ): Promise<Result<void, LmsError>> => {
      // Parameter names follow the LMS CLI convention (`playlist_id:`, `newname:`)
      // and were never verified against a live server — check the LMS CLI docs
      // here first if renaming misbehaves.
      const command: LmsCommand = [
        "playlists",
        "rename",
        `playlist_id:${id}`,
        `newname:${newName}`,
      ];
      const result = await executeCommand(command);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    /**
     * Read one page of a saved playlist's tracks.
     *
     * Command: ["playlists", "tracks", offset, limit, "playlist_id:{id}", "tags:a,l,d,A"]
     * → playlisttracks_loop with { title, artist, albumartist, album, duration }
     * plus count. A missing or empty loop is a valid empty page.
     *
     * @param id - Saved playlist ID
     * @param offset - Zero-based offset of the first track to return
     * @param limit - Maximum number of tracks to return
     * @returns Result with the page's tracks and the playlist's total count
     */
    getSavedPlaylistTracks: async (
      id: string,
      offset: number,
      limit: number,
    ): Promise<
      Result<
        {
          readonly tracks: readonly SavedPlaylistTrack[];
          readonly count: number;
        },
        LmsError
      >
    > => {
      // Tag A (albumartist) is not optional decoration: sampler tracks come back
      // from this command with no track artist at all (measured 2026-08-04 on
      // "Arne Hits"), while the queue's status command resolves the very same
      // track to "Various Artists" — without A one record shows an artist in the
      // queue and none here.
      const command: LmsCommand = [
        "playlists",
        "tracks",
        offset,
        limit,
        `playlist_id:${id}`,
        "tags:a,l,d,A",
      ];
      const result = await executeCommand(
        command,
        savedPlaylistTracksPayloadParser,
      );
      if (!result.ok) {
        return result;
      }

      // The index is the position in the whole playlist, not in this page —
      // removeSavedPlaylistTrack addresses tracks by it, so dropping the offset
      // would delete the wrong track on every page but the first.
      const tracks: readonly SavedPlaylistTrack[] = (
        result.value.playlisttracks_loop ?? []
      ).map((item, positionInPage) => ({
        index: offset + positionInPage,
        title: item.title,
        // Same trim-then-fall-through rule as buildAlbumDetail: a blank value
        // counts as missing, and an empty result stays empty — the placeholder
        // is the UI's decision, not the adapter's.
        artist: item.artist?.trim() || item.albumartist?.trim() || "",
        album: item.album ?? "",
        duration: parseDurationSeconds(item.duration),
      }));

      const reportedCount = Number(result.value.count);

      return ok({
        tracks,
        count: Number.isFinite(reportedCount) ? reportedCount : tracks.length,
      });
    },

    /**
     * Remove a single track from a saved playlist by its position.
     *
     * Command: ["playlists", "edit", "cmd:delete", "playlist_id:{id}", "index:{index}"]
     *
     * @param id - Saved playlist ID
     * @param index - Zero-based position of the track inside the playlist
     * @returns Result with void or error
     */
    removeSavedPlaylistTrack: async (
      id: string,
      index: number,
    ): Promise<Result<void, LmsError>> => {
      // Command name and parameter prefixes (`playlists edit`, `cmd:delete`,
      // `playlist_id:`, `index:`) follow the LMS CLI convention and were never
      // verified against a live server — check the LMS CLI docs here first if
      // the wrong track disappears.
      const command: LmsCommand = [
        "playlists",
        "edit",
        "cmd:delete",
        `playlist_id:${id}`,
        `index:${index}`,
      ];
      const result = await executeCommand(command);
      if (!result.ok) {
        return result;
      }
      return ok(undefined);
    },

    /**
     * Read the LMS `playlistdir` preference — the folder every saved playlist
     * is written to. An empty string means no folder is configured, and LMS
     * then refuses every playlist write.
     *
     * Command: ["pref", "playlistdir", "?"] → { _p2: "" | "/path/to/dir" }
     * Server-level: needs no player and answers immediately.
     *
     * @returns Result with the configured folder ("" when unset) or error
     */
    getPlaylistDir: async (): Promise<Result<string, LmsError>> => {
      const command: LmsCommand = ["pref", "playlistdir", "?"];
      const result = await executeCommand(command, playlistDirPayloadParser);
      if (!result.ok) {
        return result;
      }

      return ok(String(result.value._p2 ?? "").trim());
    },
  };
};
