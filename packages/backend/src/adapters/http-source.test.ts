import { describe, expect, it } from "vitest";
import { err, ok } from "@signalform/shared";
import { readJson } from "./http-source.js";

const CHALLENGE_PAGE = `
  <!DOCTYPE html>
  <html><head><title>Verifying your browser</title></head><body></body></html>`;

const htmlResponse = (body: string): Response =>
  new Response(body, {
    status: 200,
    headers: { "content-type": "text/html" },
  });

describe("readJson", () => {
  it("parses a JSON body", async () => {
    const result = await readJson(
      new Response('{"name":"Radiohead"}'),
      "ListenBrainz",
    );

    expect(result).toEqual(ok({ name: "Radiohead" }));
  });

  it("reports an HTML browser-challenge page as a rate limit, not a parse error", async () => {
    const result = await readJson(htmlResponse(CHALLENGE_PAGE), "ListenBrainz");

    expect(result).toEqual(
      err({
        type: "RateLimitError",
        message:
          "ListenBrainz returned an HTML page instead of JSON (browser challenge)",
      }),
    );
  });

  it("keeps non-HTML garbage a parse error", async () => {
    const result = await readJson(new Response("not json {"), "ListenBrainz");

    expect(result).toEqual(
      err({ type: "ParseError", message: "Invalid JSON: not json {" }),
    );
  });
});
