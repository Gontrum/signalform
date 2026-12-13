/**
 * Personal Radio — Seed Merger
 *
 * Functional core: Pure functions with NO side effects, NO IO.
 * No let declarations, no mutations, no console.log, no fetch.
 *
 * Provides track pool merging and sampling for the two-channel personal
 * radio (Kanal A = comfort, Kanal B = discovery).
 */

/**
 * Merges a comfort pool and a discovery pool into a single result array sized
 * to `totalSlots`, respecting `discoveryRatio`.
 *
 * Slot allocation:
 *   discoverySlots = Math.round(totalSlots * discoveryRatio / 100)
 *   comfortSlots   = totalSlots - discoverySlots
 *
 * Result order: discovery tracks first, comfort tracks second.
 * If a pool is shorter than its slot allocation, only the available items are used.
 *
 * Pure function — no side effects, no mutations.
 *
 * @param comfortPool    - Tracks from Kanal A (similar artists)
 * @param discoveryPool  - Tracks from Kanal B (ListenBrainz recommendations)
 * @param discoveryRatio - Percentage of slots allocated to discovery (0–100)
 * @param totalSlots     - Total number of tracks requested
 * @returns Merged readonly array of up to `totalSlots` tracks
 */
export const mergeTrackPools = <T>(
  comfortPool: readonly T[],
  discoveryPool: readonly T[],
  discoveryRatio: number,
  totalSlots: number,
): readonly T[] => {
  const discoverySlots = Math.round((totalSlots * discoveryRatio) / 100);
  const comfortSlots = totalSlots - discoverySlots;

  return [
    ...discoveryPool.slice(0, discoverySlots),
    ...comfortPool.slice(0, comfortSlots),
  ];
};

/**
 * Selects `n` elements evenly distributed across `arr`, always including the
 * first and last element when `n >= 2`.
 *
 * Index formula: `Math.round(i * (arr.length - 1) / (n - 1))` for i in 0..n-1.
 * Duplicate indices (when arr.length < n) are deduplicated.
 *
 * Edge cases:
 *   - empty array or n=0 → []
 *   - n=1              → [arr[0]]
 *   - arr.length <= n  → all elements
 *
 * Pure function — no side effects, no mutations.
 *
 * @param arr - Source array
 * @param n   - Number of elements to select
 * @returns Readonly array of up to n evenly spread elements
 */
export const spreadSample = <T>(arr: readonly T[], n: number): readonly T[] => {
  if (arr.length === 0 || n === 0) {
    return [];
  }
  if (n === 1) {
    return arr.slice(0, 1);
  }
  if (arr.length <= n) {
    return arr;
  }
  return Array.from({ length: n }, (_, i) =>
    Math.round((i * (arr.length - 1)) / (n - 1)),
  )
    .filter((idx, pos, self) => self.indexOf(idx) === pos)
    .map((idx) => arr[idx])
    .filter((item): item is T => item !== undefined);
};
