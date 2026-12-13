import { ok, err, fromThrowable, type Result } from "@signalform/shared";

export type HttpSourceError =
  | { readonly type: "NetworkError"; readonly message: string }
  | { readonly type: "TimeoutError"; readonly message: string }
  | { readonly type: "RateLimitError"; readonly message: string }
  | { readonly type: "ParseError"; readonly message: string }
  | { readonly type: "NotFoundError"; readonly message: string }
  | {
      readonly type: "ApiError";
      readonly code: number;
      readonly message: string;
    };

export type HttpSourceConfig = {
  readonly timeout: number;
  readonly baseUrl?: string;
};

type RequestOptions = {
  readonly service: string;
  readonly timeout: number;
  readonly headers?: Readonly<Record<string, string>>;
};

export const buildUrl = (
  base: string,
  path: string,
  params: Readonly<Record<string, string | number>>,
): string => {
  const url = new URL(`${base.replace(/\/+$/, "")}${path}`);
  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });
  return url.toString();
};

export const fetchResponse = (
  url: string,
  options: RequestOptions,
): Promise<Result<Response, HttpSourceError>> =>
  fetch(url, {
    ...(options.headers !== undefined ? { headers: options.headers } : {}),
    signal: AbortSignal.timeout(options.timeout),
  })
    .then<Result<Response, HttpSourceError>>((response) => ok(response))
    .catch<Result<Response, HttpSourceError>>((cause: unknown) => {
      if (cause instanceof DOMException && cause.name === "TimeoutError") {
        return err({
          type: "TimeoutError",
          message: `${options.service} request timed out`,
        });
      }
      const message =
        cause instanceof Error ? cause.message : "Unknown network error";
      return err({ type: "NetworkError", message });
    });

const parseJson = (text: string): Result<unknown, HttpSourceError> =>
  fromThrowable(
    () => JSON.parse(text),
    () => ({
      type: "ParseError",
      message: `Invalid JSON: ${text.slice(0, 100)}`,
    }),
  );

export const readText = (
  response: Response,
): Promise<Result<string, HttpSourceError>> =>
  response
    .text()
    .then<Result<string, HttpSourceError>>((text) => ok(text))
    .catch<Result<string, HttpSourceError>>((cause: unknown) =>
      err({
        type: "NetworkError",
        message:
          cause instanceof Error ? cause.message : "Failed to read response",
      }),
    );

export const readJson = async (
  response: Response,
): Promise<Result<unknown, HttpSourceError>> => {
  const textResult = await readText(response);
  if (!textResult.ok) {
    return textResult;
  }
  return parseJson(textResult.value);
};

export const statusError = (
  service: string,
  status: number,
): HttpSourceError =>
  status === 429
    ? { type: "RateLimitError", message: `${service} rate limit exceeded` }
    : {
        type: "ApiError",
        code: status,
        message: `${service} responded with status ${status}`,
      };

export const shapeError = (service: string): HttpSourceError => ({
  type: "ParseError",
  message: `Unexpected ${service} response shape`,
});

export const isOkStatus = (status: number): boolean =>
  status >= 200 && status < 300;
