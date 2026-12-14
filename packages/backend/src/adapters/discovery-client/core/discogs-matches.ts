import type {
  DiscogsArtistHit,
  DiscogsMasterHit,
} from "../../discogs-client/index.js";
import { normalizeName } from "./normalize.js";

export const exactDiscogsArtist = (
  name: string,
  hits: readonly DiscogsArtistHit[],
): DiscogsArtistHit | undefined => {
  const key = normalizeName(name);
  return key === ""
    ? undefined
    : hits.find((hit) => normalizeName(hit.name) === key);
};

export const exactDiscogsMaster = (
  artist: string,
  title: string,
  hits: readonly DiscogsMasterHit[],
): DiscogsMasterHit | undefined => {
  const artistKey = normalizeName(artist);
  const titleKey = normalizeName(title);
  if (artistKey === "" || titleKey === "") {
    return undefined;
  }
  return hits.find((hit) => {
    const [hitArtist, ...hitTitle] = hit.title.split(" - ");
    return (
      normalizeName(hitArtist ?? "") === artistKey &&
      normalizeName(hitTitle.join(" - ")) === titleKey
    );
  });
};
