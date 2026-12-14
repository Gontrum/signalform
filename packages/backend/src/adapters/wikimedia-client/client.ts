import { ok, err, type Result } from "@signalform/shared";
import { isRecord } from "../lms-client/execute.js";
import {
  buildUrl,
  fetchResponse,
  isOkStatus,
  readJson,
  shapeError,
  statusError,
} from "../http-source.js";
import type {
  WikimediaClient,
  WikimediaConfig,
  WikimediaError,
  WikipediaExtract,
} from "./types.js";

const DEFAULT_WIKIDATA_BASE_URL = "https://www.wikidata.org/w/api.php";
const defaultWikipediaBaseUrl = (language: string): string =>
  `https://${language}.wikipedia.org/w/api.php`;
const SERVICE = "Wikimedia";
// Wikimedia answers 403 to clients without a descriptive User-Agent.
const USER_AGENT = "Signalform ( https://github.com/Gontrum/signalform )";
const LANGUAGE_PATTERN = /^[a-z]{2,3}$/;
const WIKIDATA_ID_PATTERN = /^Q[1-9]\d*$/;

const isValidLanguage = (language: string): boolean =>
  LANGUAGE_PATTERN.test(language);

const invalidInput = (message: string): WikimediaError => ({
  type: "ApiError",
  code: 400,
  message,
});

const notFound = (message: string): WikimediaError => ({
  type: "NotFoundError",
  message,
});

const articleUrl = (language: string, title: string): string =>
  `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

const parseSitelinks = (
  sitelinks: unknown,
  languages: readonly string[],
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    languages.flatMap((language) => {
      const link = isRecord(sitelinks)
        ? sitelinks[`${language}wiki`]
        : undefined;
      const title = isRecord(link) ? link["title"] : undefined;
      return typeof title === "string" && title !== ""
        ? [[language, title]]
        : [];
    }),
  );

const firstPage = (body: unknown): unknown => {
  const query = isRecord(body) ? body["query"] : undefined;
  const pages = isRecord(query) ? query["pages"] : undefined;
  return Array.isArray(pages) ? pages[0] : undefined;
};

export const createWikimediaClient = (
  config: WikimediaConfig,
): WikimediaClient => {
  const wikidataBaseUrl = config.wikidataBaseUrl ?? DEFAULT_WIKIDATA_BASE_URL;
  const wikipediaBaseUrl = config.wikipediaBaseUrl ?? defaultWikipediaBaseUrl;

  const fetchJson = async (
    url: string,
  ): Promise<Result<unknown, WikimediaError>> => {
    const responseResult = await fetchResponse(url, {
      service: SERVICE,
      timeout: config.timeout,
      headers: { "User-Agent": USER_AGENT },
    });
    if (!responseResult.ok) {
      return responseResult;
    }
    const response = responseResult.value;
    if (!isOkStatus(response.status)) {
      return err(statusError(SERVICE, response.status));
    }
    return readJson(response, SERVICE);
  };

  const getSitelinks = async (
    wikidataId: string,
    languages: readonly string[],
  ): Promise<Result<Readonly<Record<string, string>>, WikimediaError>> => {
    if (!WIKIDATA_ID_PATTERN.test(wikidataId)) {
      return err(invalidInput(`Invalid Wikidata id: ${wikidataId}`));
    }
    const validLanguages = [...new Set(languages.filter(isValidLanguage))];
    if (validLanguages.length === 0) {
      return ok({});
    }
    const jsonResult = await fetchJson(
      buildUrl(wikidataBaseUrl, "", {
        action: "wbgetentities",
        ids: wikidataId,
        props: "sitelinks",
        sitefilter: validLanguages.map((l) => `${l}wiki`).join("|"),
        format: "json",
      }),
    );
    if (!jsonResult.ok) {
      return jsonResult;
    }
    const body = jsonResult.value;
    if (!isRecord(body) || !isRecord(body["entities"])) {
      return err(shapeError(SERVICE));
    }
    const entity = body["entities"][wikidataId];
    if (!isRecord(entity) || "missing" in entity) {
      return err(notFound(`Wikidata entity ${wikidataId} not found`));
    }
    return ok(parseSitelinks(entity["sitelinks"], validLanguages));
  };

  const getIntroExtract = async (
    language: string,
    title: string,
  ): Promise<Result<WikipediaExtract, WikimediaError>> => {
    if (!isValidLanguage(language)) {
      return err(invalidInput(`Invalid Wikipedia language: ${language}`));
    }
    const jsonResult = await fetchJson(
      buildUrl(wikipediaBaseUrl(language), "", {
        action: "query",
        prop: "extracts",
        exintro: 1,
        explaintext: 1,
        redirects: 1,
        titles: title,
        format: "json",
        formatversion: 2,
      }),
    );
    if (!jsonResult.ok) {
      return jsonResult;
    }
    const page = firstPage(jsonResult.value);
    if (!isRecord(page)) {
      return err(shapeError(SERVICE));
    }
    if (page["missing"] === true) {
      return err(notFound(`Wikipedia article ${language}:${title} not found`));
    }
    const resolvedTitle =
      typeof page["title"] === "string" && page["title"] !== ""
        ? page["title"]
        : title;
    const extract =
      typeof page["extract"] === "string" ? page["extract"].trim() : "";
    if (extract === "") {
      return err(
        notFound(`Wikipedia article ${language}:${title} has no intro`),
      );
    }
    return ok({
      title: resolvedTitle,
      extract,
      url: articleUrl(language, resolvedTitle),
    });
  };

  return { getSitelinks, getIntroExtract };
};
