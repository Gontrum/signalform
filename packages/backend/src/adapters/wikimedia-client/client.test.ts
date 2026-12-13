import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createWikimediaClient } from "./client.js";

const fetchMock = vi.fn();

const jsonResponse = (
  body: unknown,
  status = 200,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status,
  text: async () => JSON.stringify(body),
});

const textResponse = (
  text: string,
  status = 200,
): { readonly status: number; readonly text: () => Promise<string> } => ({
  status,
  text: async () => text,
});

const requestUrl = (index = 0): URL =>
  new URL(String(fetchMock.mock.calls[index]?.[0]));

const requestHeaders = (index = 0): unknown =>
  fetchMock.mock.calls[index]?.[1]?.headers;

const makeClient = (): ReturnType<typeof createWikimediaClient> =>
  createWikimediaClient({ timeout: 5000 });

const USER_AGENT = "Signalform ( https://github.com/Gontrum/signalform )";

const radioheadEntity = {
  entities: {
    Q44190: {
      type: "item",
      id: "Q44190",
      sitelinks: {
        dewiki: { site: "dewiki", title: "Radiohead (Band)", badges: [] },
        enwiki: { site: "enwiki", title: "Radiohead", badges: ["Q17437796"] },
      },
    },
  },
  success: 1,
};

const extractBody = (page: Readonly<Record<string, unknown>>): unknown => ({
  batchcomplete: true,
  query: { pages: [page] },
});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createWikimediaClient - getSitelinks", () => {
  it("maps sitelinks to language titles and sends the expected query", async () => {
    fetchMock.mockResolvedValue(jsonResponse(radioheadEntity));

    const result = await makeClient().getSitelinks("Q44190", ["de", "en"]);

    expect(result).toStrictEqual({
      ok: true,
      value: { de: "Radiohead (Band)", en: "Radiohead" },
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://www.wikidata.org/w/api.php",
    );
    expect(url.searchParams.get("action")).toBe("wbgetentities");
    expect(url.searchParams.get("ids")).toBe("Q44190");
    expect(url.searchParams.get("props")).toBe("sitelinks");
    expect(url.searchParams.get("sitefilter")).toBe("dewiki|enwiki");
    expect(url.searchParams.get("format")).toBe("json");
    expect(requestHeaders()).toMatchObject({ "User-Agent": USER_AGENT });
  });

  it("omits languages without a sitelink", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        entities: {
          Q44190: {
            id: "Q44190",
            sitelinks: { enwiki: { site: "enwiki", title: "Radiohead" } },
          },
        },
      }),
    );

    const result = await makeClient().getSitelinks("Q44190", ["de", "en"]);

    expect(result).toStrictEqual({ ok: true, value: { en: "Radiohead" } });
  });

  it("skips invalid languages when building the sitefilter", async () => {
    fetchMock.mockResolvedValue(jsonResponse(radioheadEntity));

    const result = await makeClient().getSitelinks("Q44190", [
      "en",
      "EN",
      "de|frwiki",
      "",
    ]);

    expect(requestUrl().searchParams.get("sitefilter")).toBe("enwiki");
    expect(result).toStrictEqual({ ok: true, value: { en: "Radiohead" } });
  });

  it("returns an empty map without a request when no language is valid", async () => {
    const result = await makeClient().getSitelinks("Q44190", ["x", "deutsch"]);

    expect(result).toStrictEqual({ ok: true, value: {} });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a malformed Wikidata id without a request", async () => {
    const result = await makeClient().getSitelinks("Q1&x=y", ["en"]);

    expect(!result.ok && result.error.type).toBe("ApiError");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps an entity flagged missing to NotFoundError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        entities: { Q999999999: { id: "Q999999999", missing: "" } },
      }),
    );

    const result = await makeClient().getSitelinks("Q999999999", ["en"]);

    expect(!result.ok && result.error.type).toBe("NotFoundError");
  });

  it("maps an absent entity to NotFoundError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ entities: {}, success: 1 }));

    const result = await makeClient().getSitelinks("Q44190", ["en"]);

    expect(!result.ok && result.error.type).toBe("NotFoundError");
  });

  it("uses a configured Wikidata base url", async () => {
    fetchMock.mockResolvedValue(jsonResponse(radioheadEntity));

    await createWikimediaClient({
      timeout: 5000,
      wikidataBaseUrl: "http://localhost:9999/w/api.php",
    }).getSitelinks("Q44190", ["en"]);

    expect(requestUrl().origin + requestUrl().pathname).toBe(
      "http://localhost:9999/w/api.php",
    );
  });
});

describe("createWikimediaClient - getIntroExtract", () => {
  it("returns the trimmed intro and sends the expected query", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        extractBody({
          pageid: 25871,
          ns: 0,
          title: "Radiohead",
          extract:
            "\n Radiohead ist eine britische Rockband.\nThe band formed in Oxford. \n",
        }),
      ),
    );

    const result = await makeClient().getIntroExtract("de", "Radiohead");

    expect(result).toStrictEqual({
      ok: true,
      value: {
        title: "Radiohead",
        extract:
          "Radiohead ist eine britische Rockband.\nThe band formed in Oxford.",
        url: "https://de.wikipedia.org/wiki/Radiohead",
      },
    });
    const url = requestUrl();
    expect(url.origin + url.pathname).toBe(
      "https://de.wikipedia.org/w/api.php",
    );
    expect(url.searchParams.get("action")).toBe("query");
    expect(url.searchParams.get("prop")).toBe("extracts");
    expect(url.searchParams.get("exintro")).toBe("1");
    expect(url.searchParams.get("explaintext")).toBe("1");
    expect(url.searchParams.get("redirects")).toBe("1");
    expect(url.searchParams.get("titles")).toBe("Radiohead");
    expect(url.searchParams.get("format")).toBe("json");
    expect(url.searchParams.get("formatversion")).toBe("2");
    expect(requestHeaders()).toMatchObject({ "User-Agent": USER_AGENT });
  });

  it("builds the url from the redirect-resolved title with spaces and umlauts", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        extractBody({
          pageid: 1,
          ns: 0,
          title: "Die Ärzte (Band)",
          extract: "Die Ärzte sind eine Punkband aus Berlin.",
        }),
      ),
    );

    const result = await makeClient().getIntroExtract("de", "Die Aerzte");

    expect(requestUrl().searchParams.get("titles")).toBe("Die Aerzte");
    expect(result.ok && result.value.title).toBe("Die Ärzte (Band)");
    expect(result.ok && result.value.url).toBe(
      "https://de.wikipedia.org/wiki/Die_%C3%84rzte_(Band)",
    );
  });

  it("maps a missing page to NotFoundError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(extractBody({ ns: 0, title: "Nope", missing: true })),
    );

    const result = await makeClient().getIntroExtract("en", "Nope");

    expect(!result.ok && result.error.type).toBe("NotFoundError");
  });

  it("maps a whitespace-only extract to NotFoundError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        extractBody({ pageid: 2, ns: 0, title: "Stub", extract: " \n " }),
      ),
    );

    const result = await makeClient().getIntroExtract("en", "Stub");

    expect(!result.ok && result.error.type).toBe("NotFoundError");
  });

  it("rejects an invalid language without a request", async () => {
    const result = await makeClient().getIntroExtract(
      "evil.com/x",
      "Radiohead",
    );

    expect(result).toStrictEqual({
      ok: false,
      error: {
        type: "ApiError",
        code: 400,
        message: "Invalid Wikipedia language: evil.com/x",
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses a configured Wikipedia base url per language", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(extractBody({ title: "Radiohead", extract: "Text." })),
    );

    await createWikimediaClient({
      timeout: 5000,
      wikipediaBaseUrl: (lang) => `http://localhost:9999/${lang}/api.php`,
    }).getIntroExtract("fr", "Radiohead");

    expect(requestUrl().origin + requestUrl().pathname).toBe(
      "http://localhost:9999/fr/api.php",
    );
  });

  it("maps a body without pages to ParseError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ batchcomplete: true }));

    const result = await makeClient().getIntroExtract("en", "Radiohead");

    expect(!result.ok && result.error.type).toBe("ParseError");
  });
});

describe("createWikimediaClient - transport errors", () => {
  it("maps HTTP 403 to ApiError with the status code", async () => {
    fetchMock.mockResolvedValue(textResponse("Forbidden", 403));

    const result = await makeClient().getSitelinks("Q44190", ["en"]);

    expect(!result.ok && result.error).toMatchObject({
      type: "ApiError",
      code: 403,
    });
  });

  it("maps HTTP 500 to ApiError with the status code", async () => {
    fetchMock.mockResolvedValue(textResponse("oops", 500));

    const result = await makeClient().getIntroExtract("en", "Radiohead");

    expect(!result.ok && result.error).toMatchObject({
      type: "ApiError",
      code: 500,
    });
  });

  it("maps HTTP 429 to RateLimitError", async () => {
    fetchMock.mockResolvedValue(textResponse("slow down", 429));

    const result = await makeClient().getIntroExtract("en", "Radiohead");

    expect(!result.ok && result.error.type).toBe("RateLimitError");
  });

  it("maps malformed JSON to ParseError", async () => {
    fetchMock.mockResolvedValue(textResponse("<html>not json</html>"));

    const result = await makeClient().getSitelinks("Q44190", ["en"]);

    expect(!result.ok && result.error.type).toBe("ParseError");
  });

  it("maps an AbortSignal timeout to TimeoutError", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await makeClient().getIntroExtract("en", "Radiohead");

    expect(!result.ok && result.error.type).toBe("TimeoutError");
  });

  it("maps a network failure to NetworkError", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));

    const result = await makeClient().getSitelinks("Q44190", ["en"]);

    expect(!result.ok && result.error).toStrictEqual({
      type: "NetworkError",
      message: "ECONNREFUSED",
    });
  });
});
