import type { Result } from "@signalform/shared";
import type { HttpSourceConfig, HttpSourceError } from "../http-source.js";

export type WikimediaConfig = Omit<HttpSourceConfig, "baseUrl"> & {
  readonly wikidataBaseUrl?: string;
  readonly wikipediaBaseUrl?: (language: string) => string;
};

export type WikimediaError = HttpSourceError;

export type WikipediaExtract = {
  readonly title: string;
  readonly extract: string;
  readonly url: string;
};

export type WikimediaClient = {
  readonly getSitelinks: (
    wikidataId: string,
    languages: readonly string[],
  ) => Promise<Result<Readonly<Record<string, string>>, WikimediaError>>;
  readonly getIntroExtract: (
    language: string,
    title: string,
  ) => Promise<Result<WikipediaExtract, WikimediaError>>;
};
