import { addToSlidingWindow } from "./diversity-service.js";
import { getTrackUrlKey } from "./identity.js";
import { addRadioUrls, type RadioUrlCounts } from "./radio-urls.js";

type RadioStartMarksInput = {
  readonly urls: readonly string[];
  readonly artists?: readonly string[];
  readonly windowSize: number;
};

type RadioStartMarks = {
  readonly radioUrlCounts: RadioUrlCounts;
  readonly recentArtists: readonly string[];
};

const toUrlKeys = (urls: readonly string[]): readonly string[] =>
  urls.flatMap((url) => {
    const urlKey = getTrackUrlKey({ url });
    return urlKey === undefined ? [] : [urlKey];
  });

const toRecentArtists = (
  artists: readonly string[],
  windowSize: number,
): readonly string[] =>
  artists.reduce<readonly string[]>(
    (window, artist) => addToSlidingWindow(window, artist, windowSize),
    [],
  );

export const buildRadioStartMarks = (
  input: RadioStartMarksInput,
): RadioStartMarks => ({
  radioUrlCounts: addRadioUrls({}, toUrlKeys(input.urls)),
  recentArtists: toRecentArtists(input.artists ?? [], input.windowSize),
});
