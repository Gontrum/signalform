import type { FastifyInstance } from "fastify";
import type { LmsClient } from "../../../adapters/lms-client/index.js";
import type { DiscoveryClient } from "../../../adapters/discovery-client/index.js";
import { loadConfig } from "../../../infrastructure/config/index.js";
import { requestListenBrainzCredentials } from "../../users/index.js";
import { mergeTrackPools, spreadSample } from "../core/seed-merger.js";
import { scoreArtistsFromHistory } from "../core/artist-scorer.js";
import {
  dedupeArtistNames,
  interleaveByArtist,
} from "../core/candidate-diversity.js";
import {
  setPersonalRadioContext,
  setRadioModeEnabledState,
  shuffleWithRandom,
  resolvePlayableUrls,
  playAndQueue,
} from "../../radio-mode/index.js";

const MAX_INITIAL_TRACKS = 8;
const MAX_CANDIDATE_SEARCHES = 50;

export const createPersonalRadioRoute = (
  server: FastifyInstance,
  lmsClient: LmsClient,
  discoveryClient: DiscoveryClient,
): void => {
  server.post("/api/personal-radio/start", async (request, reply) => {
    const configResult = loadConfig();
    if (!configResult.ok) {
      return reply.status(400).send({ error: "Configuration unavailable" });
    }
    const config = configResult.value;

    if (!config.personalRadioEnabled) {
      return reply.status(400).send({ error: "Personal Radio is not enabled" });
    }

    const { username } = requestListenBrainzCredentials(
      config,
      request.headers,
    );
    if (username === undefined) {
      return reply
        .status(400)
        .send({ error: "No ListenBrainz username configured" });
    }

    // Step 1: Fetch user listening history in parallel
    const [lovedResult, topOverallResult, topRecentResult] = await Promise.all([
      discoveryClient.getUserLovedTracks(username, 30),
      discoveryClient.getUserTopArtists(username, "overall", 10),
      discoveryClient.getUserTopArtists(username, "7day", 5),
    ]);

    if (!lovedResult.ok && !topOverallResult.ok && !topRecentResult.ok) {
      return reply.status(503).send({ error: "Listening history unavailable" });
    }

    // Step 2: Score artists from listening history using immutable reduce
    const lovedArtists = lovedResult.ok ? lovedResult.value : [];
    const recentArtists = topRecentResult.ok ? topRecentResult.value : [];
    const overallArtists = topOverallResult.ok ? topOverallResult.value : [];

    const seedArtists = scoreArtistsFromHistory({
      lovedArtists: lovedArtists.map((t) => t.artist),
      recentTopArtists: recentArtists.map((a) => a.name),
      overallTopArtists: overallArtists.map((a) => a.name),
    });

    if (seedArtists.length === 0) {
      return reply.status(404).send({ error: "No listening history found" });
    }

    // Step 3: Similar artists for comfort, recommendations for discovery
    const top3Seeds = seedArtists.slice(0, 3);
    const [similarResults, recommendedResult] = await Promise.all([
      Promise.all(
        top3Seeds.map((seed) => discoveryClient.getSimilarArtists(seed, 15)),
      ),
      discoveryClient.getRecommendedTracks(username, 15),
    ]);

    // Step 4: Pick 5 similar artists spread across the list from each seed
    const pickedSimilarArtists = dedupeArtistNames(
      similarResults.flatMap((result) =>
        result.ok ? spreadSample(result.value, 5).map((a) => a.name) : [],
      ),
    );

    // Step 5: Fetch top tracks for picked similar artists
    const trackResults = await Promise.all(
      pickedSimilarArtists.map((a) => discoveryClient.getArtistTopTracks(a, 8)),
    );

    const allTracks = trackResults.flatMap((r) => (r.ok ? r.value : []));

    const discoveryTracks = recommendedResult.ok ? recommendedResult.value : [];

    // Step 6: Exclude recently played tracks
    const recentResult = await discoveryClient.getUserRecentTracks(
      username,
      30,
    );
    const recentKeys = new Set<string>(
      recentResult.ok
        ? recentResult.value.map(
            (t) => `${t.artist.toLowerCase()}|||${t.name.toLowerCase()}`,
          )
        : [],
    );

    const candidateTracks = allTracks.filter(
      (t) =>
        !recentKeys.has(`${t.artist.toLowerCase()}|||${t.name.toLowerCase()}`),
    );

    const discoveryPool = discoveryTracks.filter(
      (t) =>
        !recentKeys.has(`${t.artist.toLowerCase()}|||${t.name.toLowerCase()}`),
    );

    // Step 7: Blend comfort + discovery based on personalRadioDiscovery ratio
    const discoveryRatio = config.personalRadioDiscovery;
    const shuffledComfort = interleaveByArtist(
      shuffleWithRandom(candidateTracks, Math.random),
    );
    const shuffledDiscovery = interleaveByArtist(
      shuffleWithRandom(discoveryPool, Math.random),
    );

    const blendedCandidates = mergeTrackPools(
      shuffledComfort,
      shuffledDiscovery,
      discoveryRatio,
      MAX_CANDIDATE_SEARCHES,
    );

    // Step 8: LMS search — collect up to MAX_INITIAL_TRACKS playable URLs
    const { playableUrls, artists } = await resolvePlayableUrls(
      { lmsClient },
      blendedCandidates.slice(0, MAX_CANDIDATE_SEARCHES),
      MAX_INITIAL_TRACKS,
      { maxPerArtist: 1 },
    );

    if (playableUrls.length === 0) {
      return reply.status(404).send({ error: "No playable tracks found" });
    }

    // Step 9: Start playback; the radio context is set as soon as the first track plays
    const started = await playAndQueue(
      { lmsClient },
      playableUrls,
      artists,
      () => {
        setPersonalRadioContext({
          username,
          seedArtists: [...seedArtists],
          cycle: 1,
        });
        setRadioModeEnabledState(true);
      },
    );
    if (!started.ok) {
      return reply.status(503).send({ error: "LMS unavailable" });
    }

    return reply
      .status(200)
      .send({ tracksAdded: started.value.tracksAdded, seedArtists });
  });
};
