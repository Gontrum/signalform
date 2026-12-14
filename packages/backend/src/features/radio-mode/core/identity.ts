import type { SearchResult } from "../../../adapters/lms-client/index.js";

const normalizeIdentityPart = (value: string | undefined): string =>
  (value ?? "").trim().toLowerCase();

export const getQueueTrackRepeatKey = (track: {
  readonly title: string;
  readonly artist: string;
}): string =>
  [
    normalizeIdentityPart(track.artist),
    normalizeIdentityPart(track.title),
  ].join("::");

export const getSearchResultRepeatKey = (result: SearchResult): string =>
  [
    normalizeIdentityPart(result.artist),
    normalizeIdentityPart(result.title),
  ].join("::");

export const getTrackUrlKey = (track: {
  readonly url?: string;
}): string | undefined => {
  const trimmed = track.url?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};

export const dedupeByUrlKey = <T extends { readonly url: string }>(
  items: readonly T[],
): readonly T[] => {
  const urlKeys = items.map(getTrackUrlKey);
  return items.filter((_, index) => {
    const urlKey = urlKeys[index];
    return urlKey !== undefined && urlKeys.indexOf(urlKey) === index;
  });
};
