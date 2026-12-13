import type { DiscoveryServiceError, EnrichmentError } from "./types.js";

/**
 * Maps a DiscoveryError to an EnrichmentError.
 * NotFoundError → { type: "NotFound" }
 * All other errors → { type: "Unavailable" }
 */
export const mapDiscoveryError = (
  error: DiscoveryServiceError,
): EnrichmentError => {
  if (error.type === "NotFoundError") {
    return { type: "NotFound", message: error.message };
  }
  return { type: "Unavailable", message: error.message };
};
