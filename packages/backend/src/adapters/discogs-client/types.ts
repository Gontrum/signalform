import type { Result, TagDescriptor } from "@signalform/shared";

export type DiscogsSearchResult = {
  readonly title: string;
  readonly year?: number;
  readonly coverImageUrl?: string;
};

export type DiscogsQuery = {
  readonly tag: TagDescriptor;
  readonly text?: string;
};

// totalItems is Discogs' own corpus total, not the length of results —
// results stays capped by the client's page limit.
export type DiscogsSearchPage = {
  readonly results: readonly DiscogsSearchResult[];
  readonly totalItems: number;
};

export type DiscogsArtistProfile = {
  readonly name: string;
  readonly profile?: string;
};

export type DiscogsMaster = {
  readonly title: string;
  readonly notes?: string;
  readonly genres: readonly string[];
  readonly styles: readonly string[];
};

export type DiscogsArtistHit = {
  readonly id: number;
  readonly name: string;
};

export type DiscogsMasterHit = {
  readonly id: number;
  readonly title: string;
};

export type DiscogsError =
  | { readonly type: "NotConfigured"; readonly message: string }
  | { readonly type: "NetworkError"; readonly message: string }
  | { readonly type: "TimeoutError"; readonly message: string }
  | { readonly type: "ParseError"; readonly message: string }
  | {
      readonly type: "HttpError";
      readonly status: number;
      readonly message: string;
    };

export type DiscogsClient = {
  readonly searchReleases: (
    query: DiscogsQuery,
  ) => Promise<Result<DiscogsSearchPage, DiscogsError>>;
  readonly getArtistProfile: (
    id: number,
  ) => Promise<Result<DiscogsArtistProfile, DiscogsError>>;
  readonly getMaster: (
    id: number,
  ) => Promise<Result<DiscogsMaster, DiscogsError>>;
  readonly searchArtists: (
    name: string,
  ) => Promise<Result<readonly DiscogsArtistHit[], DiscogsError>>;
  readonly searchMasters: (
    artist: string,
    title: string,
  ) => Promise<Result<readonly DiscogsMasterHit[], DiscogsError>>;
};
