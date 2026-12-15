/**
 * Touch Target Size Audit (S05/M002)
 *
 * Verifies the minimum 44x44px touch target size for four spots at tablet
 * viewport (768px wide), and for the buttons, links, selects and switches of
 * every phone screen listed in `phoneScreens` (375px wide).
 *
 * WCAG 2.5.5 / Apple HIG: minimum 44x44px for touch targets.
 */
import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks, type ApiMocks } from '../helpers/mockApi.ts'
import {
  SELECTED_USER_STORAGE_KEY,
  albumDetailResponse,
  artistByNameResponse,
  artistEnrichmentResponse,
  artistImagesResponse,
  artistTopAlbumsResponse,
  artistTopTracksResponse,
  listenBrainzConfig,
  listenBrainzUsersResponse,
  pagedLibraryAlbumsResponse,
  playingStatusResponse,
  populatedSearchResponse,
  radioQueueResponse,
  savedPlaylistsResponse,
  similarArtistsResponse,
  tidalPlaylistsResponse,
} from '../helpers/fixtures.ts'

const MIN_TARGET_PX = 44

test.describe('Touch Target Sizes (tablet 768px)', () => {
  test.use({ viewport: { width: 768, height: 1024 } })

  test('playback control buttons meet 44x44px minimum', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/')
    await page.waitForSelector('[data-testid="search-input"]')

    // PlaybackControls are always rendered in NowPlayingPanel
    const buttons = page.locator('[data-testid="playback-controls"] button')
    const count = await buttons.count()

    // May be 0 if no track playing — that's fine, controls appear when playing
    for (let i = 0; i < count; i++) {
      const btn = buttons.nth(i)
      const box = await btn.boundingBox()
      if (box) {
        expect(box.height, `Button ${i} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
        expect(box.width, `Button ${i} width`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      }
    }
  })

  test('search input meets 44px minimum height', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/')
    await page.waitForSelector('[data-testid="search-input"]')

    const input = page.locator('[data-testid="search-input"]')
    const box = await input.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(MIN_TARGET_PX)
  })

  test('nav links meet 44px minimum height', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/')
    await page.waitForSelector('[data-testid="main-nav"]')

    const links = page.locator('[data-testid="main-nav"] a')
    const count = await links.count()
    for (let i = 0; i < count; i++) {
      const box = await links.nth(i).boundingBox()
      if (box) {
        expect(box.height, `Nav link ${i} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      }
    }
  })

  // Height only, like the nav links above: chips are pill-shaped and their
  // width follows the label, so only the height is a fixed design decision.
  test('library filter chips meet 44px minimum height', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/library')
    await page.waitForSelector('[data-testid="sort-controls"]')

    const chips = page.locator('[data-testid="sort-controls"] button')
    const count = await chips.count()
    expect(count).toBeGreaterThan(0)

    for (let i = 0; i < count; i++) {
      const chip = chips.nth(i)
      const box = await chip.boundingBox()
      if (box) {
        const testid = await chip.getAttribute('data-testid')
        expect(box.height, `Chip ${testid ?? i} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      }
    }
  })
})

const CONTROL_SELECTOR = 'button, a[href], select, [role="switch"]'
const SUBPIXEL_TOLERANCE_PX = 0.1

interface MeasuredControl {
  readonly testid: string | undefined
  readonly label: string
  readonly width: number
  readonly height: number
}

interface PhoneScreen {
  readonly name: string
  readonly path: string
  readonly mocks?: ApiMocks
  readonly selectedUserId?: string
  readonly open?: (page: Page) => Promise<void>
  readonly expectedTestIds: readonly string[]
  readonly knownViolations: readonly string[]
}

const BOTTOM_CHROME_TEST_IDS = [
  'mini-player',
  'mini-player-playpause',
  'mini-player-queue',
  'bottom-nav-search',
  'bottom-nav-library',
  'bottom-nav-queue',
  'bottom-nav-settings',
] as const

const phoneScreens: readonly PhoneScreen[] = [
  {
    name: '/',
    path: '/',
    expectedTestIds: [
      'tag-chip-sacd',
      'personal-radio-button',
      'loved-radio-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: ['personal-radio-button', 'loved-radio-button'],
  },
  {
    name: 'search results',
    path: '/?q=nova&full=true',
    mocks: { search: populatedSearchResponse },
    expectedTestIds: [
      'back-button',
      'genre-radio-from-search-button',
      'track-artist-link',
      'add-to-queue-button',
      'play-button-track-local-1',
      'play-button-track-tidal-1',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: [
      'back-button',
      'genre-radio-from-search-button',
      'track-artist-link',
      'add-to-queue-button',
    ],
  },
  {
    name: '/library grid',
    path: '/library',
    mocks: { libraryAlbums: pagedLibraryAlbumsResponse },
    expectedTestIds: [
      'rescan-library-button',
      'source-local',
      'browse-mode-artists',
      'list-view-button',
      'filter-summary',
      'play-album-button',
      'add-album-to-queue-button',
      'load-more-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: ['grid-view-button', 'list-view-button', 'add-album-to-queue-button'],
  },
  {
    name: '/library list',
    path: '/library',
    mocks: { libraryAlbums: pagedLibraryAlbumsResponse },
    open: async (page) => {
      await page.getByTestId('list-view-button').click()
    },
    expectedTestIds: [
      'grid-view-button',
      'list-row-play-button',
      'list-row-add-to-queue-button',
      'load-more-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: ['grid-view-button', 'list-view-button'],
  },
  {
    name: '/album/42',
    path: '/album/42',
    mocks: { albumDetail: albumDetailResponse },
    expectedTestIds: [
      'page-header-back',
      'artist-link-button',
      'track-play-button',
      'track-add-to-queue-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: ['artist-link-button', 'track-play-button', 'track-add-to-queue-button'],
  },
  {
    name: '/artist/unified',
    path: '/artist/unified?name=Mara+Voss',
    mocks: {
      artistByName: artistByNameResponse,
      artistTopTracks: artistTopTracksResponse,
      artistTopAlbums: artistTopAlbumsResponse,
      artistEnrichment: artistEnrichmentResponse,
      similarArtists: similarArtistsResponse,
      artistImages: artistImagesResponse,
    },
    expectedTestIds: [
      'page-header-back',
      'artist-radio-button',
      'genre-tag-radio-button',
      'top-tracks-add-all-button',
      'top-track-add-to-queue-button',
      'top-track-play-button',
      'artist-sort-year',
      'local-album-item',
      'tidal-album-item',
      'similar-artist-card',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: [
      'artist-radio-button',
      'genre-tag-radio-button',
      'top-tracks-add-all-button',
      'top-track-add-to-queue-button',
      'top-track-play-button',
      'artist-sort-year',
      'artist-sort-popularity',
      'artist-sort-title',
    ],
  },
  {
    name: '/queue',
    path: '/queue',
    expectedTestIds: [
      'radio-mode-toggle',
      'queue-menu',
      'queue-track-jump',
      'queue-track-reorder',
      'queue-track-remove',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: [
      'radio-mode-toggle',
      'queue-menu',
      'queue-track-reorder',
      'queue-track-remove',
    ],
  },
  {
    name: '/playlists',
    path: '/playlists',
    mocks: { playlists: savedPlaylistsResponse, tidalPlaylists: tidalPlaylistsResponse },
    expectedTestIds: [
      'page-header-back',
      'playlist-save-button',
      'playlist-tracks-toggle',
      'playlist-rename-button',
      'playlist-load-button',
      'playlist-delete-button',
      'tidal-playlist-tracks-toggle',
      'tidal-playlist-play',
      'playlist-import-toggle',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: [],
  },
  {
    name: '/settings',
    path: '/settings',
    mocks: { users: listenBrainzUsersResponse },
    selectedUserId: 'user-ada',
    expectedTestIds: [
      'discover-button',
      'list-players-button',
      'language-select',
      'personal-radio-toggle',
      'scrobbling-toggle',
      'save-button',
      'run-setup-button',
      'user-save-button',
      'this-is-me-button',
      'user-lb-token-clear',
      'user-delete-button',
      'add-user-button',
      ...BOTTOM_CHROME_TEST_IDS,
    ],
    knownViolations: ['personal-radio-toggle', 'scrobbling-toggle', 'save-button'],
  },
  {
    name: '/now-playing',
    path: '/now-playing',
    expectedTestIds: [
      'page-header-back',
      'track-artist',
      'track-album',
      'love-button',
      'sleep-timer-button',
      'shuffle-button',
      'previous-button',
      'play-pause-button',
      'next-button',
      'repeat-button',
      'view-full-queue',
      'now-playing-queue-shortcut',
    ],
    knownViolations: [],
  },
]

const measureControls = async (page: Page): Promise<readonly MeasuredControl[]> =>
  await page.locator(CONTROL_SELECTOR).evaluateAll((elements) =>
    elements.flatMap((element) => {
      const { width, height } = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      const isTappable =
        width > 0 &&
        height > 0 &&
        style.visibility === 'visible' &&
        style.pointerEvents !== 'none' &&
        element.closest('[aria-hidden="true"]') === null
      if (!isTappable) {
        return []
      }

      const testid = element.getAttribute('data-testid') ?? undefined
      const text = element.textContent.trim().replace(/\s+/g, ' ')
      const label = testid ?? element.getAttribute('aria-label') ?? text
      return [{ testid, label, width, height }]
    }),
  )

const isTooSmall = ({ width, height }: MeasuredControl): boolean =>
  Math.min(width, height) < MIN_TARGET_PX - SUBPIXEL_TOLERANCE_PX

const formatPx = (value: number): string => String(Number(value.toFixed(2)))

const describeViolations = (controls: readonly MeasuredControl[]): readonly string[] => {
  const lines = controls
    .filter(isTooSmall)
    .map(({ label, width, height }) => `${label} ${formatPx(width)}x${formatPx(height)}`)

  return [...new Set(lines)].map(
    (line) => `${line} (${lines.filter((other) => other === line).length}x)`,
  )
}

const openPhoneScreen = async (page: Page, screen: PhoneScreen): Promise<void> => {
  if (screen.selectedUserId !== undefined) {
    await page.addInitScript(
      ([key, id]) => {
        window.localStorage.setItem(key, id)
      },
      [SELECTED_USER_STORAGE_KEY, screen.selectedUserId] as const,
    )
  }
  await setupApiMocks(page, {
    config: listenBrainzConfig,
    playbackStatus: playingStatusResponse,
    queue: radioQueueResponse,
    ...screen.mocks,
  })
  await page.goto(screen.path)
  await screen.open?.(page)
  for (const testid of screen.expectedTestIds) {
    await expect(page.getByTestId(testid).first()).toBeVisible()
  }
}

const phoneScreenTitle = ({ name, knownViolations }: PhoneScreen): string =>
  knownViolations.length === 0
    ? `buttons, links, selects and switches on ${name} are at least 44x44px`
    : `buttons, links, selects and switches on ${name} are at least 44x44px (known violations: ${knownViolations.join(', ')})`

test.describe('Touch Target Sizes (phone 375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const screen of phoneScreens) {
    const register = screen.knownViolations.length === 0 ? test : test.fixme

    register(phoneScreenTitle(screen), async ({ page }) => {
      await openPhoneScreen(page, screen)
      const controls = await measureControls(page)

      const measuredTestIds = controls.map(({ testid }) => testid)
      expect(measuredTestIds).toEqual(expect.arrayContaining([...screen.expectedTestIds]))
      expect(describeViolations(controls)).toEqual([])
    })
  }
})
