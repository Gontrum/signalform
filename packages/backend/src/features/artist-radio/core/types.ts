/**
 * Artist Radio — Domain Types
 *
 * Functional core: Pure domain types with NO side effects.
 * All types are readonly (immutability enforced).
 */

import type {
  ArtistTopTrack as DiscoveryArtistTopTrack,
  SimilarArtist as DiscoverySimilarArtist,
} from "../../../adapters/discovery-client/index.js";

/** A candidate track to search for in LMS */
export type ArtistRadioSeed = {
  readonly name: string;
  readonly artist: string;
  readonly isFromSeedArtist: boolean;
};

export type { DiscoveryArtistTopTrack, DiscoverySimilarArtist };
