import { ok, err, fromThrowable, type Result } from "@signalform/shared";
import { isRecord } from "../lms-client/execute.js";
import { createThrottle, type Throttle } from "../throttle.js";
import type {
  DiscogsArtistHit,
  DiscogsArtistProfile,
  DiscogsClient,
  DiscogsError,
  DiscogsMaster,
  DiscogsMasterHit,
  DiscogsQuery,
  DiscogsSearchPage,
  DiscogsSearchResult,
} from "./types.js";

const DISCOGS_API_URL = "https://api.discogs.com";
const DISCOGS_SEARCH_URL = `${DISCOGS_API_URL}/database/search`;
const REQUEST_TIMEOUT_MS = 8000;
const RESULTS_PER_PAGE = 100;
const MAX_PAGES = 5;
const LOOKUP_RESULTS = 10;
// Discogs allows 60 authenticated requests/min — 1100ms between requests keeps us under it.
const REQUEST_INTERVAL_MS = 1100;
const USER_AGENT = "Signalform/1.0";

type DiscogsPage = {
  readonly pages: number;
  readonly items: number;
  readonly results: readonly DiscogsSearchResult[];
};

type FetchPage = (page: number) => Promise<Result<DiscogsPage, DiscogsError>>;

const parseYear = (value: unknown): number | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const year = Number.parseInt(value, 10);
  return Number.isNaN(year) || year <= 0 ? undefined : year;
};

const parseCoverImageUrl = (
  entry: Record<string, unknown>,
): string | undefined => {
  const coverImage = entry["cover_image"];
  if (typeof coverImage === "string" && coverImage !== "") {
    return coverImage;
  }
  const thumb = entry["thumb"];
  return typeof thumb === "string" && thumb !== "" ? thumb : undefined;
};

const parseResults = (value: unknown): readonly DiscogsSearchResult[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry): readonly DiscogsSearchResult[] => {
    if (!isRecord(entry) || typeof entry["title"] !== "string") {
      return [];
    }

    const title = entry["title"];
    if (title === "") {
      return [];
    }

    const year = parseYear(entry["year"]);
    const coverImageUrl = parseCoverImageUrl(entry);
    return [
      {
        title,
        ...(year !== undefined ? { year } : {}),
        ...(coverImageUrl !== undefined ? { coverImageUrl } : {}),
      },
    ];
  });
};

const parsePaginationNumber = (
  value: unknown,
  field: string,
  fallback: number,
): number => {
  if (!isRecord(value)) {
    return fallback;
  }
  const pagination = value["pagination"];
  if (!isRecord(pagination) || typeof pagination[field] !== "number") {
    return fallback;
  }
  return pagination[field];
};

const parsePage = (value: unknown): DiscogsPage => ({
  pages: parsePaginationNumber(value, "pages", 1),
  items: parsePaginationNumber(value, "items", 0),
  results: parseResults(isRecord(value) ? value["results"] : undefined),
});

const parseJson = (text: string): Result<unknown, DiscogsError> => {
  return fromThrowable(
    () => JSON.parse(text),
    () => ({
      type: "ParseError",
      message: `Invalid JSON: ${text.slice(0, 100)}`,
    }),
  );
};

const collapseWhitespace = (value: string): string =>
  value.trim().replace(/\s+/g, " ");

export const buildQueryParams = (
  query: DiscogsQuery,
): Readonly<Record<string, string>> => {
  const text = collapseWhitespace(query.text ?? "");
  if (query.tag.mode === "format") {
    return {
      format: query.tag.term,
      ...(text !== "" ? { q: text } : {}),
    };
  }
  return { q: collapseWhitespace(`${query.tag.term} ${text}`) };
};

const buildUrl = (query: DiscogsQuery, page: number): string => {
  const url = new URL(DISCOGS_SEARCH_URL);
  Object.entries(buildQueryParams(query)).forEach(([name, value]) => {
    url.searchParams.set(name, value);
  });
  url.searchParams.set("type", "release");
  url.searchParams.set("per_page", String(RESULTS_PER_PAGE));
  url.searchParams.set("page", String(page));
  return url.toString();
};

const buildHeaders = (token: string): Readonly<Record<string, string>> => ({
  "User-Agent": USER_AGENT,
  Authorization: `Discogs token=${token}`,
});

type TokenSource = string | (() => string | undefined);

const readToken = (source: TokenSource | undefined): string | undefined => {
  const token = typeof source === "function" ? source() : source;
  const trimmed = token?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};

const NOT_CONFIGURED: DiscogsError = {
  type: "NotConfigured",
  message: "Discogs token is not configured",
};

type RequestJson = (url: string) => Promise<Result<unknown, DiscogsError>>;

const fetchJson = async (
  url: string,
  headers: Readonly<Record<string, string>>,
): Promise<Result<unknown, DiscogsError>> => {
  const responseResult = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
    .then<Result<Response, DiscogsError>>((response) => ok(response))
    .catch<Result<Response, DiscogsError>>((cause: unknown) => {
      if (cause instanceof DOMException && cause.name === "TimeoutError") {
        return err({
          type: "TimeoutError",
          message: "Discogs request timed out",
        });
      }
      const message =
        cause instanceof Error ? cause.message : "Unknown network error";
      return err({ type: "NetworkError", message });
    });

  if (!responseResult.ok) {
    return responseResult;
  }

  const response = responseResult.value;
  if (response.status >= 400) {
    return err({
      type: "HttpError",
      status: response.status,
      message: `Discogs responded with status ${response.status}`,
    });
  }

  return parseJson(await response.text());
};

const createRequestJson = (
  tokenSource: TokenSource | undefined,
  throttle: Throttle,
): RequestJson => {
  return async (url) => {
    const token = readToken(tokenSource);
    if (token === undefined) {
      return err(NOT_CONFIGURED);
    }
    const headers = buildHeaders(token);
    return throttle(() => fetchJson(url, headers));
  };
};

const requestPage = async (
  requestJson: RequestJson,
  query: DiscogsQuery,
  page: number,
): Promise<Result<DiscogsPage, DiscogsError>> => {
  const result = await requestJson(buildUrl(query, page));
  return result.ok ? ok(parsePage(result.value)) : result;
};

const collectRemainingPages = async (
  fetchPage: FetchPage,
  collected: readonly DiscogsSearchResult[],
  page: number,
  totalPages: number,
): Promise<readonly DiscogsSearchResult[]> => {
  if (page > totalPages) {
    return collected;
  }

  const pageResult = await fetchPage(page);
  if (!pageResult.ok) {
    return collected;
  }

  return collectRemainingPages(
    fetchPage,
    [...collected, ...pageResult.value.results],
    page + 1,
    totalPages,
  );
};

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

const stringList = (value: unknown): readonly string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];

const malformed = (what: string): DiscogsError => ({
  type: "ParseError",
  message: `Unexpected Discogs ${what} response`,
});

const parseArtistProfile = (
  value: unknown,
): Result<DiscogsArtistProfile, DiscogsError> => {
  if (!isRecord(value) || typeof value["name"] !== "string") {
    return err(malformed("artist"));
  }
  const profile = optionalString(value["profile"]);
  return ok({
    name: value["name"],
    ...(profile !== undefined ? { profile } : {}),
  });
};

const parseMaster = (value: unknown): Result<DiscogsMaster, DiscogsError> => {
  if (!isRecord(value) || typeof value["title"] !== "string") {
    return err(malformed("master"));
  }
  const notes = optionalString(value["notes"]);
  return ok({
    title: value["title"],
    ...(notes !== undefined ? { notes } : {}),
    genres: stringList(value["genres"]),
    styles: stringList(value["styles"]),
  });
};

const parseSearchHits = (value: unknown): readonly DiscogsMasterHit[] => {
  const results = isRecord(value) ? value["results"] : undefined;
  if (!Array.isArray(results)) {
    return [];
  }
  return results.flatMap((entry): readonly DiscogsMasterHit[] =>
    isRecord(entry) &&
    typeof entry["id"] === "number" &&
    typeof entry["title"] === "string" &&
    entry["title"] !== ""
      ? [{ id: entry["id"], title: entry["title"] }]
      : [],
  );
};

const buildLookupUrl = (
  type: "artist" | "master",
  params: Readonly<Record<string, string>>,
): string => {
  const url = new URL(DISCOGS_SEARCH_URL);
  url.searchParams.set("type", type);
  Object.entries(params).forEach(([name, value]) => {
    url.searchParams.set(name, collapseWhitespace(value));
  });
  url.searchParams.set("per_page", String(LOOKUP_RESULTS));
  return url.toString();
};

export const createDiscogsClient = (
  token?: string | (() => string | undefined),
): DiscogsClient => {
  const requestJson = createRequestJson(
    token,
    createThrottle(REQUEST_INTERVAL_MS),
  );

  return {
    searchReleases: async (
      query: DiscogsQuery,
    ): Promise<Result<DiscogsSearchPage, DiscogsError>> => {
      const fetchPage: FetchPage = (page) =>
        requestPage(requestJson, query, page);

      const firstPage = await fetchPage(1);
      if (!firstPage.ok) {
        return firstPage;
      }

      const totalPages = Math.min(firstPage.value.pages, MAX_PAGES);
      const results = await collectRemainingPages(
        fetchPage,
        firstPage.value.results,
        2,
        totalPages,
      );

      return ok({ results, totalItems: firstPage.value.items });
    },

    getArtistProfile: async (
      id: number,
    ): Promise<Result<DiscogsArtistProfile, DiscogsError>> => {
      const result = await requestJson(`${DISCOGS_API_URL}/artists/${id}`);
      return result.ok ? parseArtistProfile(result.value) : result;
    },

    getMaster: async (
      id: number,
    ): Promise<Result<DiscogsMaster, DiscogsError>> => {
      const result = await requestJson(`${DISCOGS_API_URL}/masters/${id}`);
      return result.ok ? parseMaster(result.value) : result;
    },

    searchArtists: async (
      name: string,
    ): Promise<Result<readonly DiscogsArtistHit[], DiscogsError>> => {
      const result = await requestJson(buildLookupUrl("artist", { q: name }));
      return result.ok
        ? ok(
            parseSearchHits(result.value).map(({ id, title }) => ({
              id,
              name: title,
            })),
          )
        : result;
    },

    searchMasters: async (
      artist: string,
      title: string,
    ): Promise<Result<readonly DiscogsMasterHit[], DiscogsError>> => {
      const result = await requestJson(
        buildLookupUrl("master", { artist, release_title: title }),
      );
      return result.ok ? ok(parseSearchHits(result.value)) : result;
    },
  };
};
