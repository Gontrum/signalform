export type SimilarArtist = {
  readonly name: string;
  readonly mbid?: string;
  readonly match: number;
  readonly url: string;
};

export type ArtistEnrichment = {
  readonly name: string;
  readonly mbid?: string;
  readonly listeners: number;
  readonly playcount: number;
  readonly tags: readonly string[];
  /** Plain-text artist summary; empty when no article exists */
  readonly bio: string;
};

export type AlbumEnrichment = {
  readonly name: string;
  readonly mbid?: string;
  readonly listeners: number;
  readonly playcount: number;
  readonly tags: readonly string[];
  /** Plain-text album summary; empty when no article exists */
  readonly wiki: string;
};

export type EnrichmentError =
  | { readonly type: "NotFound"; readonly message: string }
  | { readonly type: "Unavailable"; readonly message: string };

export type DiscoveryArtistInfo = {
  readonly name: string;
  readonly mbid?: string;
  readonly listeners: number;
  readonly playcount: number;
  readonly tags: readonly string[];
  readonly bio: string;
};

export type DiscoveryAlbumInfo = {
  readonly name: string;
  readonly mbid?: string;
  readonly listeners: number;
  readonly playcount: number;
  readonly tags: readonly string[];
  readonly wiki: string;
};

export type DiscoveryServiceError = {
  readonly type: string;
  readonly message: string;
};
