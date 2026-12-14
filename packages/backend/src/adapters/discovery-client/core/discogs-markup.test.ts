import { describe, expect, it } from "vitest";
import { cleanDiscogsMarkup } from "./discogs-markup.js";

describe("cleanDiscogsMarkup", () => {
  it("returns an empty string unchanged", () => {
    expect(cleanDiscogsMarkup("")).toBe("");
  });

  it("replaces artist references with the artist name", () => {
    expect(cleanDiscogsMarkup("Worked with [a=Talking Heads].")).toBe(
      "Worked with Talking Heads.",
    );
  });

  it("replaces label references with the label name", () => {
    expect(cleanDiscogsMarkup("Signed to [l=Sire].")).toBe("Signed to Sire.");
  });

  it("strips the numeric disambiguation suffix from named references", () => {
    expect(cleanDiscogsMarkup("[a=Low (2)] and [l=Mute (13)]")).toBe(
      "Low and Mute",
    );
  });

  it("keeps parentheses in names that are not a numeric suffix", () => {
    expect(cleanDiscogsMarkup("[a=Sunn O))) (Live)]")).toBe("Sunn O))) (Live)");
  });

  it("replaces url links with their text", () => {
    expect(
      cleanDiscogsMarkup("See [url=http://x.example/a]True Stories[/url] now"),
    ).toBe("See True Stories now");
  });

  it("removes bold, italic and underline tags", () => {
    expect(cleanDiscogsMarkup("[b]bold[/b] [i]italic[/i] [u]under[/u]")).toBe(
      "bold italic under",
    );
  });

  it("removes id-only references and the spaces they leave behind", () => {
    expect(
      cleanDiscogsMarkup(
        "a [r=767600] b [m=42] c [a123] d [l7] e [r99] f [m1] g",
      ),
    ).toBe("a b c d e f g");
  });

  it("leaves non-numeric release and master references untouched", () => {
    expect(cleanDiscogsMarkup("[r=Remain In Light]")).toBe(
      "[r=Remain In Light]",
    );
  });

  it("converts CRLF to LF and collapses three or more newlines to two", () => {
    expect(cleanDiscogsMarkup("one\r\n\r\n\r\n\r\ntwo\r\nthree")).toBe(
      "one\n\ntwo\nthree",
    );
  });

  it("trims surrounding whitespace and spaces at line edges", () => {
    expect(cleanDiscogsMarkup("  first [r=1]\r\n  second  ")).toBe(
      "first\nsecond",
    );
  });

  it("cleans a realistic multi-paragraph profile", () => {
    const profile =
      "American singer and guitarist, best known as founding member of [a=Talking Heads].\r\n\r\n" +
      "He wrote and directed the film [url=http://www.imdb.com/title/tt0092076/]True Stories[/url] [r=767600] " +
      "and founded the label [l=Luaka Bop (2)].\r\n\r\n" +
      "Collaborated with [a=Brian Eno] [a2] on [i]My Life in the Bush of Ghosts[/i].";
    expect(cleanDiscogsMarkup(profile)).toBe(
      "American singer and guitarist, best known as founding member of Talking Heads.\n\n" +
        "He wrote and directed the film True Stories and founded the label Luaka Bop.\n\n" +
        "Collaborated with Brian Eno on My Life in the Bush of Ghosts.",
    );
  });
});
