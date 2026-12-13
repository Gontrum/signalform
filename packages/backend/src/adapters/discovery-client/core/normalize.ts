const round3 = (value: number): number => Math.round(value * 1000) / 1000;

const clampUnit = (value: number): number => Math.min(1, Math.max(0, value));

export const scoresToMatches = (
  scores: readonly number[],
): readonly number[] => {
  const max = scores.reduce(
    (acc, score) => (Number.isFinite(score) && score > acc ? score : acc),
    0,
  );
  return scores.map((score) =>
    max > 0 && Number.isFinite(score) ? round3(clampUnit(score / max)) : 0,
  );
};

export const positionToMatch = (index: number, total: number): number =>
  total > 0 && Number.isFinite(index) && Number.isFinite(total)
    ? round3(clampUnit(1 - index / total))
    : 0;

const stripLatinDiacritics = (value: string): string =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC");

const replaceAmpersand = (value: string): string =>
  value.replace(/&/g, " and ");

const removePunctuation = (value: string): string =>
  value.replace(/[^\p{L}\p{N}\s]/gu, "");

const collapseWhitespace = (value: string): string =>
  value.replace(/\s+/g, " ").trim();

const dropLeadingThe = (value: string): string => value.replace(/^the /, "");

export const normalizeName = (name: string): string =>
  dropLeadingThe(
    collapseWhitespace(
      removePunctuation(
        replaceAmpersand(stripLatinDiacritics(name).toLowerCase()),
      ),
    ),
  );

const MIN_CONFIDENT_SCORE = 90;

export const pickBestMatch = <
  T extends { readonly name: string; readonly score?: number },
>(
  query: string,
  candidates: readonly T[],
): T | undefined => {
  const target = normalizeName(query);
  const exact =
    target === ""
      ? undefined
      : candidates.find(
          (candidate) => normalizeName(candidate.name) === target,
        );
  return (
    exact ??
    candidates.find(
      (candidate) =>
        candidate.score !== undefined && candidate.score >= MIN_CONFIDENT_SCORE,
    )
  );
};

const RANKED_RECORD_TYPES: ReadonlySet<string> = new Set(["album", "ep"]);

const keepHigherFansPerTitle = <
  T extends { readonly title: string; readonly fans: number },
>(
  albums: readonly T[],
): readonly T[] =>
  albums.filter((album, index) => {
    const key = normalizeName(album.title);
    return albums.every(
      (other, otherIndex) =>
        otherIndex === index ||
        normalizeName(other.title) !== key ||
        other.fans < album.fans ||
        (other.fans === album.fans && otherIndex > index),
    );
  });

export const rankAlbumsByFans = <
  T extends {
    readonly title: string;
    readonly fans: number;
    readonly recordType: string;
  },
>(
  albums: readonly T[],
): readonly T[] =>
  [
    ...keepHigherFansPerTitle(
      albums.filter((album) =>
        RANKED_RECORD_TYPES.has(album.recordType.toLowerCase()),
      ),
    ),
  ].sort((a, b) => b.fans - a.fans);
