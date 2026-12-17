/**
 * LMS Tidal Albums Domain Methods
 *
 * Factory function for Tidal album browse LMS client methods:
 * getTidalAlbums, getTidalAlbumTracks, getTidalArtistAlbums, getTidalFeaturedAlbums.
 *
 * All methods are injected with ExecuteDeps (executeCommand, executeCommandWithRetry, config).
 */

import { ok, type Result } from "@signalform/shared";
import type {
  LmsError,
  TidalAlbumRaw,
  TidalArtistAlbumRaw,
  TidalTrackRaw,
} from "./types.js";
import { type ExecuteDeps } from "./execute.js";
import {
  tidalTracksPayloadParser,
  tidalAlbumsPayloadParser,
  tidalArtistAlbumsPayloadParser,
  executeTidalItems,
} from "./schemas.js";

export type TidalArtistSection = "albums" | "singles" | "compilations";

const ARTIST_SECTION_POSITION: Readonly<Record<TidalArtistSection, number>> = {
  albums: 1,
  singles: 2,
  compilations: 3,
};

export type TidalAlbumsMethods = {
  readonly getTidalAlbums: (
    offset: number,
    limit: number,
  ) => Promise<
    Result<
      { readonly albums: readonly TidalAlbumRaw[]; readonly count: number },
      LmsError
    >
  >;
  readonly getTidalAlbumTracks: (
    albumId: string,
    offset: number,
    limit: number,
  ) => Promise<
    Result<
      { readonly tracks: readonly TidalTrackRaw[]; readonly count: number },
      LmsError
    >
  >;
  readonly getTidalArtistAlbums: (
    artistId: string,
    offset: number,
    limit: number,
    section?: TidalArtistSection,
  ) => Promise<
    Result<
      {
        readonly albums: readonly TidalArtistAlbumRaw[];
        readonly count: number;
      },
      LmsError
    >
  >;
  readonly getTidalFeaturedAlbums: (
    offset: number,
    limit: number,
  ) => Promise<
    Result<
      { readonly albums: readonly TidalAlbumRaw[]; readonly count: number },
      LmsError
    >
  >;
  readonly getTidalAlbumParentItems: (albumId: string) => Promise<
    Result<
      {
        readonly items: readonly TidalArtistAlbumRaw[];
        readonly count: number;
      },
      LmsError
    >
  >;
};

/**
 * Creates the Tidal albums domain methods bound to the provided ExecuteDeps.
 */
export const createTidalAlbumsMethods = (
  deps: ExecuteDeps,
): TidalAlbumsMethods => {
  const { executeCommand } = deps;

  // Both getTidalAlbums (item_id:4) and getTidalFeaturedAlbums (item_id:1.0.1)
  // browse the tidalAlbumsPayloadParser shape, differing only in the item id.
  const fetchAlbumsByItemId =
    (itemId: string) =>
    async (
      offset: number,
      limit: number,
    ): Promise<
      Result<
        { readonly albums: readonly TidalAlbumRaw[]; readonly count: number },
        LmsError
      >
    > => {
      const result = await executeTidalItems(
        executeCommand,
        tidalAlbumsPayloadParser,
        offset,
        limit,
        itemId,
      );

      if (!result.ok) {
        return result;
      }

      return ok({ albums: result.value.items, count: result.value.count });
    };

  return {
    /**
     * Get albums from the user's Tidal library.
     *
     * Uses Tidal plugin items command with item_id:4 ("Alben" = user's library albums).
     * Live probe 2026-03-15: name = "{title} - {artist}", image = relative LMS proxy path.
     *
     * @param offset - Pagination start index
     * @param limit - Maximum albums to return (max 500)
     * @returns Result with raw album list + total count or error
     */
    getTidalAlbums: fetchAlbumsByItemId("4"),

    /**
     * Get tracks from a specific Tidal album.
     *
     * Uses Tidal plugin items command with item_id:{albumId} to browse into the album.
     * Album IDs are positional indices like "4.0", "4.1" from getTidalAlbums.
     *
     * @param albumId - Tidal album item ID (e.g. "4.0")
     * @param offset - Pagination start index
     * @param limit - Maximum tracks to return
     * @returns Result with raw track list + total count or error
     */
    getTidalAlbumTracks: async (
      albumId: string,
      offset: number,
      limit: number,
    ): Promise<
      Result<
        { readonly tracks: readonly TidalTrackRaw[]; readonly count: number },
        LmsError
      >
    > => {
      const result = await executeTidalItems(
        executeCommand,
        tidalTracksPayloadParser,
        offset,
        limit,
        albumId,
      );

      if (!result.ok) {
        return result;
      }

      return ok({ tracks: result.value.items, count: result.value.count });
    },

    /**
     * Get one release section (albums, singles & EPs, or compilations) of a Tidal artist.
     *
     * Uses Tidal plugin items command with item_id:{artistId}.{position}. Positions in the
     * artist submenu are fixed: 1 albums, 2 EPs & singles, 3 compilations.
     *
     * Live probe 2026-03-15:
     * - Artist IDs: "6.0", "6.1", etc. (from getTidalArtists / item_id:6 browse)
     * - Album IDs: "{artistId}.{position}.0", "{artistId}.{position}.1", etc.
     * - name field: album title ONLY — NOT "{title} - {artist}" (differs from TidalAlbumRaw)
     *
     * @param artistId - Tidal artist item ID (e.g. "6.0")
     * @param offset - Pagination start index
     * @param limit - Maximum albums to return (max 500)
     * @param section - Release section to browse (default "albums")
     * @returns Result with raw album list + total count or error
     */
    getTidalArtistAlbums: async (
      artistId: string,
      offset: number,
      limit: number,
      section: TidalArtistSection = "albums",
    ): Promise<
      Result<
        {
          readonly albums: readonly TidalArtistAlbumRaw[];
          readonly count: number;
        },
        LmsError
      >
    > => {
      const result = await executeTidalItems(
        executeCommand,
        tidalArtistAlbumsPayloadParser,
        offset,
        limit,
        `${artistId}.${ARTIST_SECTION_POSITION[section]}`,
      );

      if (!result.ok) {
        return result;
      }

      return ok({ albums: result.value.items, count: result.value.count });
    },

    /**
     * Get Tidal Featured albums (item_id:1.0.1 = Featured → Neu → Alben).
     *
     * Entry point into Tidal catalog without requiring user favorites.
     * Live probe 2026-03-16: returns ~52 albums in "Title - Artist" format (TidalAlbumRaw).
     * Album IDs: "1.0.1.0", "1.0.1.1", etc. — compatible with isTidalAlbumId (see @signalform/shared).
     *
     * @param offset - Pagination start index
     * @param limit - Maximum albums to return (max 500)
     * @returns Result with raw album list + total count or error
     */
    getTidalFeaturedAlbums: fetchAlbumsByItemId("1.0.1"),

    getTidalAlbumParentItems: async (
      albumId: string,
    ): Promise<
      Result<
        {
          readonly items: readonly TidalArtistAlbumRaw[];
          readonly count: number;
        },
        LmsError
      >
    > => {
      const dotIndex = albumId.lastIndexOf(".");
      if (dotIndex === -1) {
        return ok({ items: [], count: 0 });
      }

      const parentId = albumId.substring(0, dotIndex);
      // The last segment IS the album's 0-based index within the parent list.
      // Fetching offset=albumIndex, limit=1 retrieves exactly the one item we need.
      // Using limit:999 on the full parent list crashes LMS for prolific artists
      // like Berliner Philharmoniker who have hundreds of albums in their catalog.
      const albumIndex = parseInt(albumId.substring(dotIndex + 1), 10);
      if (isNaN(albumIndex)) {
        return ok({ items: [], count: 0 });
      }

      const result = await executeTidalItems(
        executeCommand,
        tidalArtistAlbumsPayloadParser,
        albumIndex,
        1,
        parentId,
      );

      if (!result.ok) {
        return result;
      }

      return ok({ items: result.value.items, count: result.value.count });
    },
  };
};
