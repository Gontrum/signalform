import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

export const playingStatusWithProgressResponse = {
  status: 'playing',
  currentTime: 65,
  trackDuration: 240,
  volume: 70,
  currentTrack: {
    id: 'track-1',
    title: 'Money',
    artist: 'Pink Floyd',
    album: 'Dark Side of the Moon',
    url: 'file:///music/money.flac',
    source: 'local',
    // ProgressBar's trackDuration comes from currentTrack.duration (see
    // usePlaybackStore's setTrack), not the top-level trackDuration field —
    // kept equal to it here so the expected "1:05 / 4:00" is unambiguous.
    duration: 240,
  },
  queuePreview: [],
}

export const breakpoints = [
  { name: 'phone (375x812)', width: 375, height: 812 },
  { name: 'tablet (768x1024)', width: 768, height: 1024 },
  { name: 'desktop (1440x900)', width: 1440, height: 900 },
]

export const analyzeA11y = async (
  page: Page,
): Promise<Awaited<ReturnType<AxeBuilder['analyze']>>> =>
  await new AxeBuilder({ page }).exclude('.vue-devtools__anchor-btn').analyze()
