import { ok, err, type Result } from "@signalform/shared";
import {
  fetchResponse,
  isOkStatus,
  readJson,
  statusError,
} from "../http-source.js";
import type { ListenBrainzError } from "./types.js";

export const SERVICE = "ListenBrainz";

const NO_CONTENT = 204;

type Headers = Readonly<Record<string, string>>;

export type RequestOptions = {
  readonly timeout: number;
  readonly headers?: Headers;
};

export const authHeaders = (token: string): Headers => ({
  Authorization: `Token ${token}`,
});

export const readOptions = (
  timeout: number,
  getToken: (() => string | undefined) | undefined,
): RequestOptions => {
  const token = getToken?.()?.trim();
  return token ? { timeout, headers: authHeaders(token) } : { timeout };
};

const toFetchError = (cause: unknown): ListenBrainzError => {
  if (cause instanceof DOMException && cause.name === "TimeoutError") {
    return { type: "TimeoutError", message: `${SERVICE} request timed out` };
  }
  return {
    type: "NetworkError",
    message: cause instanceof Error ? cause.message : "Unknown network error",
  };
};

const sendPost = (
  url: string,
  body: unknown,
  options: RequestOptions,
): Promise<Result<Response, ListenBrainzError>> =>
  fetch(url, {
    method: "POST",
    headers: { ...options.headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(options.timeout),
  })
    .then<Result<Response, ListenBrainzError>>((response) => ok(response))
    .catch<Result<Response, ListenBrainzError>>((cause: unknown) =>
      err(toFetchError(cause)),
    );

// Labs answers errors with an HTML page — never parse non-2xx bodies.
const readOkBody = (
  response: Response,
  allowNoContent: boolean,
): Promise<Result<unknown, ListenBrainzError>> => {
  if (!isOkStatus(response.status)) {
    return Promise.resolve(err(statusError(SERVICE, response.status)));
  }
  if (allowNoContent && response.status === NO_CONTENT) {
    return Promise.resolve(ok(undefined));
  }
  return readJson(response, SERVICE);
};

const fetchGet = async (
  url: string,
  options: RequestOptions,
  allowNoContent: boolean,
): Promise<Result<unknown, ListenBrainzError>> => {
  const responseResult = await fetchResponse(url, {
    service: SERVICE,
    ...options,
  });
  if (!responseResult.ok) {
    return responseResult;
  }
  return readOkBody(responseResult.value, allowNoContent);
};

export const fetchBody = (
  url: string,
  options: RequestOptions,
): Promise<Result<unknown, ListenBrainzError>> => fetchGet(url, options, false);

export const fetchOptionalBody = (
  url: string,
  options: RequestOptions,
): Promise<Result<unknown, ListenBrainzError>> => fetchGet(url, options, true);

export const postJson = async (
  url: string,
  body: unknown,
  options: RequestOptions,
): Promise<Result<unknown, ListenBrainzError>> => {
  const responseResult = await sendPost(url, body, options);
  if (!responseResult.ok) {
    return responseResult;
  }
  return readOkBody(responseResult.value, false);
};
