const stripDisambiguation = (name: string): string =>
  name.replace(/\s+\(\d+\)$/, "");

const replaceUrlLinks = (text: string): string =>
  text.replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, "$1");

const replaceNamedReferences = (text: string): string =>
  text.replace(/\[[al]=([^\]]+)\]/g, (_match, name: string) =>
    stripDisambiguation(name.trim()),
  );

const removeIdReferences = (text: string): string =>
  text.replace(/\[(?:[rm]=\d+|[almr]\d+)\]/g, "");

const removeFormattingTags = (text: string): string =>
  text.replace(/\[\/?[biu]\]/gi, "");

const normalizeWhitespace = (text: string): string =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export const cleanDiscogsMarkup = (text: string): string =>
  normalizeWhitespace(
    removeFormattingTags(
      removeIdReferences(replaceNamedReferences(replaceUrlLinks(text))),
    ),
  );
