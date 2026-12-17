/**
 * WCAG AA Color Contrast Audit (S02/M002)
 *
 * Runs axe-core color-contrast checks on key views using mocked APIs, once in
 * light and once in dark.
 * Requires: pnpm dev running on localhost:3000 (or webServer in playwright.config.ts).
 *
 * axe-core uses real browser computed styles — this is the only reliable way
 * to check color contrast (happy-dom/jsdom don't compute CSS).
 */
import { test, expect } from '@playwright/test'
import {
  describeInBothSchemes,
  dropRequest,
  expectSufficientContrast,
  failRequest,
  playingStatus,
} from '../helpers/contrast.ts'
import { openFilterPopover } from '../helpers/libraryFilters.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  albumDetailResponse,
  artistByNameResponse,
  artistTopTracksResponse,
  listenBrainzConfig,
  localAlbumSearchResult,
  localTrack,
  radioQueueResponse,
  recentlyAddedAlbumsResponse,
  savedPlaylistsResponse,
  tagAlbumsResponse,
  tidalAlbumSearchResult,
  tidalTrack,
} from '../helpers/fixtures.ts'

const streamingOnlyAlbum = {
  id: 'streaming-artist::streaming-album',
  source: 'tidal' as const,
  title: 'Streaming Only Album',
  artist: 'Streaming Artist',
  trackCount: 8,
}

const searchWithTidalNotice = {
  tracks: [
    {
      ...localTrack,
      duration: 240,
      availableSources: [
        { source: 'local' as const, url: localTrack.url },
        { source: 'tidal' as const, url: tidalTrack.url },
      ],
    },
  ],
  albums: [localAlbumSearchResult, tidalAlbumSearchResult, streamingOnlyAlbum],
  artists: [],
  tags: [],
  query: 'test',
  totalResults: 4,
  tidalAvailable: false,
}

// axe skips single-character text, so track and position numbers need two digits.
const radioQueue = {
  ...radioQueueResponse,
  tracks: radioQueueResponse.tracks.map((track) => ({ ...track, position: track.position + 10 })),
  radioBoundaryIndex: 2,
}

const albumDetail = {
  ...albumDetailResponse,
  tracks: albumDetailResponse.tracks.map((track) => ({
    ...track,
    trackNumber: track.trackNumber + 10,
  })),
}

const autocompleteWithQuality = {
  suggestions: [
    {
      id: 'album::pink-floyd::animals',
      type: 'album' as const,
      artist: 'Pink Floyd',
      album: 'Animals',
      quality: {
        format: 'FLAC' as const,
        bitrate: 1411200,
        bitDepth: 16,
        sampleRate: 44100,
        lossless: true,
      },
    },
    {
      id: 'album::pink-floyd::meddle',
      type: 'album' as const,
      artist: 'Pink Floyd',
      album: 'Meddle',
      quality: {
        format: 'FLAC' as const,
        bitrate: 4608000,
        bitDepth: 24,
        sampleRate: 96000,
        lossless: true,
      },
    },
  ],
  query: 'pink',
}

const userWithoutToken = {
  users: [{ id: 'user-ada', name: 'Ada', hasListenBrainzToken: false }],
}

const userWithToken = {
  users: [
    { id: 'user-ada', name: 'Ada', listenBrainzUsername: 'ada_lb', hasListenBrainzToken: true },
  ],
}

const allKeysConfig = { ...listenBrainzConfig, hasFanartKey: true, hasDiscogsToken: true }

describeInBothSchemes('WCAG AA Color Contrast', () => {
  test('search view (home) has no color-contrast violations', async ({ page }) => {
    await setupApiMocks(page, {
      config: listenBrainzConfig,
      libraryAlbums: recentlyAddedAlbumsResponse,
    })
    await page.goto('/')
    await page.waitForSelector('[data-testid="search-input"]')
    await expect(page.getByTestId('recently-added-album').first()).toBeVisible()
    await expect(page.getByTestId('loved-radio-button')).toBeVisible()

    await expectSufficientContrast(page, [
      'Recently added',
      recentlyAddedAlbumsResponse.albums[0]!.title,
      recentlyAddedAlbumsResponse.albums[0]!.artist,
      'Personal Radio',
      'Music that fits what you listen to',
      'Loved Tracks Radio',
      'Your loved tracks in random order',
    ])
  })

  test('search view (home) with the ListenBrainz hint has no color-contrast violations', async ({
    page,
  }) => {
    await setupApiMocks(page, { config: { personalRadioEnabled: true } })
    await page.goto('/')
    await expect(page.getByTestId('radio-profile-listenbrainz-hint')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="radio-profile-listenbrainz-hint"'])
  })

  test('queue view has no color-contrast violations', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/queue')
    // waitForLoadState('networkidle') is avoided here: socket.io abort-retries
    // keep the network busy indefinitely when no backend is running in CI.
    await expect(page.getByTestId('queue-track')).toHaveCount(1)

    await expectSufficientContrast(page, ['Queued Track', 'Queue Artist · 4:00'])
  })
})

describeInBothSchemes('WCAG AA Color Contrast with data on screen', (colours) => {
  // Tall enough that nothing under test sits outside a scroller's visible area.
  test.use({ viewport: { width: 1280, height: 1200 } })

  test('search results with the Tidal notice', async ({ page }) => {
    await setupApiMocks(page, { search: searchWithTidalNotice })
    await page.goto('/')
    await page.getByTestId('search-input').fill('test')
    await page.getByTestId('search-input').press('Enter')

    await expect(page.getByTestId('tidal-unavailable-warning')).toBeVisible()
    await expect(page.getByTestId('track-row-note')).toBeVisible()
    await expect(page.getByTestId('track-row-duration')).toBeVisible()
    await expect(page.getByTestId('play-album-text')).toHaveCount(2)
    const albumBadge = page.getByRole('img', { name: 'Source: Tidal', exact: true })
    await expect(albumBadge).toHaveCount(1)
    await expect(
      page.getByTestId(`album-result-item-${streamingOnlyAlbum.id}`).getByTestId('quality-badge'),
    ).toHaveAccessibleName('Source: Tidal')

    await expectSufficientContrast(page, [
      'Tidal is currently unavailable.',
      'data-testid="track-row-note"',
      'data-testid="track-row-duration"',
      'data-testid="play-album-text"',
      'aria-label="Source: Tidal"',
    ])
  })

  for (const status of ['playing', 'paused'] as const) {
    test(`search results with the ${status} track marked`, async ({ page }) => {
      await setupApiMocks(page, {
        search: searchWithTidalNotice,
        playbackStatus: { ...playingStatus, status },
      })
      await page.goto('/?q=test&full=true')
      await expect(page.getByTestId('track-row-play')).toHaveAttribute('aria-current', 'true')

      await expectSufficientContrast(page, [
        'data-testid="track-row-title"',
        'data-testid="track-row-subline"',
        'data-testid="track-row-note"',
        'data-testid="track-row-duration"',
      ])
    })
  }

  test('search hint below the minimum query length', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/')
    await page.getByTestId('search-input').fill('t')
    await expect(page.getByTestId('min-length-hint')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="min-length-hint"'])
  })

  test('autocomplete with a highlighted suggestion, then the highlighted footer', async ({
    page,
  }) => {
    await setupApiMocks(page, { autocomplete: autocompleteWithQuality })
    await page.goto('/')
    const input = page.getByTestId('search-input')
    await input.fill('pink')

    const row = page.getByTestId('suggestion-item-0')
    const footer = page.getByTestId('autocomplete-footer-hint')
    await expect(row.getByTestId('quality-badge')).toBeVisible()

    await input.press('ArrowDown')
    await expect(row).toHaveAttribute('aria-selected', 'true')
    await expect(row).toHaveCSS('background-color', colours.accentTint)
    await expect(row).toHaveCSS('box-shadow', colours.accentInsetRing)
    await expectSufficientContrast(page, ['FLAC 16/44.1', 'FLAC 24/96', 'Animals', 'Meddle'])

    await input.press('ArrowDown')
    await input.press('ArrowDown')
    await expect(footer).toHaveAttribute('aria-selected', 'true')
    await expect(row).toHaveAttribute('aria-selected', 'false')
    await expect(footer).toHaveCSS('background-color', colours.accentTint)
    await expect(footer).toHaveCSS('box-shadow', colours.accentInsetRing)
    await expect(row.getByTestId('quality-badge')).toBeVisible()
    await expectSufficientContrast(page, [await footer.innerText(), 'FLAC 16/44.1', 'FLAC 24/96'])
  })

  test('queue with radio rows and a failed jump', async ({ page }) => {
    await setupApiMocks(page, { queue: radioQueue })
    await failRequest(page, '/api/queue/jump')
    await page.goto('/queue')
    await page.getByTestId('queue-track-jump').nth(1).click()

    const banner = page.getByTestId('queue-jump-error')
    await expect(banner).toBeVisible()
    await expect(page.getByTestId('radio-boundary')).toBeVisible()

    await expectSufficientContrast(page, [
      await banner.innerText(),
      'Radio Mode',
      'Artist C',
      '>13<',
    ])

    const reorder = page.getByTestId('queue-track-reorder')
    await expect(reorder.nth(1)).toHaveCSS('color', colours.textMuted)
    await expect(reorder.nth(2)).toHaveCSS('color', colours.textMuted)
  })

  test('queue in select mode with every row selected', async ({ page }) => {
    await setupApiMocks(page, { queue: radioQueue })
    await page.goto('/queue')
    await page.getByTestId('queue-menu').click()
    await page.getByTestId('queue-select-mode-toggle').click()
    await page.getByTestId('queue-select-all').getByRole('checkbox').check()

    await expect(page.getByTestId('queue-remove-selected-button')).toBeEnabled()

    await expectSufficientContrast(page, ['(3)'])
  })

  test('queue menu with a pending clear confirmation', async ({ page }) => {
    await setupApiMocks(page, { queue: radioQueue })
    await page.goto('/queue')
    await page.getByTestId('queue-menu').click()
    const clearButton = page.getByTestId('queue-clear-button')
    await clearButton.click()

    await expect(clearButton).toHaveText('Clear?')

    await expectSufficientContrast(page, ['Clear?'])
  })

  test('playlists with a pending delete', async ({ page }) => {
    await setupApiMocks(page, { playlists: savedPlaylistsResponse })
    await page.goto('/playlists')
    await page.getByTestId('playlist-delete-button').first().click()

    const confirmation = page.getByTestId('playlist-delete-confirm')
    await expect(confirmation).toBeVisible()

    await expectSufficientContrast(page, [await confirmation.innerText()])
  })

  test('settings with a pending profile delete', async ({ page }) => {
    await setupApiMocks(page, { config: listenBrainzConfig, users: userWithoutToken })
    await page.goto('/settings')
    const deleteButton = page.getByTestId('user-delete-button').first()
    await deleteButton.click()

    await expect(deleteButton).toHaveText('Delete?')

    await expectSufficientContrast(page, ['data-testid="user-delete-button"'])
  })

  test('settings with every API key configured', async ({ page }) => {
    await setupApiMocks(page, { config: allKeysConfig })
    await page.goto('/settings')
    await expect(page.getByTestId('fanart-key-configured')).toBeVisible()
    await expect(page.getByTestId('discogs-token-configured')).toBeVisible()
    await expect(page.getByTestId('listenbrainz-token-configured')).toBeVisible()

    await expectSufficientContrast(page, [
      'data-testid="fanart-key-configured"',
      'data-testid="discogs-token-configured"',
      'data-testid="listenbrainz-token-configured"',
    ])
  })

  test('settings with a saved profile that has a token', async ({ page }) => {
    await setupApiMocks(page, { users: userWithToken })
    await page.goto('/settings')
    await page.getByTestId('user-save-button').click()
    await expect(page.getByTestId('user-lb-token-set')).toBeVisible()
    await expect(page.getByTestId('user-saved')).toBeVisible()

    await expectSufficientContrast(page, [
      'data-testid="user-lb-token-set"',
      'data-testid="user-saved"',
    ])
  })

  test('now playing with a failed pause', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatus })
    await failRequest(page, '/api/playback/pause')
    await page.goto('/now-playing')
    await page.getByTestId('play-pause-button').click()

    const banner = page.getByTestId('playback-error')
    await expect(banner).toBeVisible()

    await expectSufficientContrast(page, [await banner.getByRole('button').innerText()])
  })

  test('now playing with a running sleep timer', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatus })
    await page.route(
      (url: URL) => url.pathname === '/api/playback/sleep',
      (route) => route.fulfill({ json: { remainingSeconds: 1800 } }),
    )
    await page.goto('/now-playing')
    await expect(page.getByTestId('sleep-timer-remaining')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="sleep-timer-remaining"'])
  })

  test('album detail', async ({ page }) => {
    await setupApiMocks(page, { albumDetail })
    await page.goto('/album/42')
    await expect(page.getByTestId('track-row')).toHaveCount(2)

    await expectSufficientContrast(page, [
      'data-testid="artist-link-button"',
      'data-testid="play-album-text"',
      'data-testid="album-menu-text"',
      'data-testid="track-row-number"',
      'data-testid="track-row-subline"',
      'data-testid="track-row-duration"',
    ])
  })

  for (const { variant, fails, text } of [
    { variant: 'info', fails: false, text: 'Added to queue' },
    { variant: 'error', fails: true, text: 'Could not add to queue' },
  ] as const) {
    test(`album detail with an ${variant} toast`, async ({ page }) => {
      await setupApiMocks(page, { albumDetail })
      if (fails) {
        await failRequest(page, '/api/queue/add')
      }
      await page.goto('/album/42')
      await page.getByTestId('track-row-menu').first().click()
      await page.getByTestId('queue-menu-add-to-end').click()
      await expect(page.getByTestId('toast-message')).toHaveText(text)

      await expectSufficientContrast(page, ['data-testid="toast-message"'])
    })
  }

  test('artist top tracks', async ({ page }) => {
    // axe skips single-character text, so the ranks need two digits.
    const tracks = artistTopTracksResponse.tracks.map((track) => ({
      ...track,
      rank: track.rank + 10,
    }))
    await setupApiMocks(page, {
      artistByName: artistByNameResponse,
      artistTopTracks: { ...artistTopTracksResponse, tracks },
    })
    await page.goto('/artist/unified?name=Mara+Voss')
    await expect(page.getByTestId('track-row')).toHaveCount(2)

    await expectSufficientContrast(page, [
      'data-testid="track-row-number"',
      'data-testid="track-row-title"',
      'data-testid="track-row-subline"',
    ])
  })

  test('library list view', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/library')
    await page.getByTestId('list-view-button').click()
    await expect(page.getByTestId('list-row-year')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="list-row-year"'])
  })

  test('library filter popover with an active and an adjusted filter', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/library')
    await openFilterPopover(page)
    await page.getByTestId('sort-chip-recently-added').click()
    await page.getByTestId('decade-chip-2010s').click()
    await expect(page.getByTestId('filter-adjusted-message')).toBeVisible()
    await expect(page.getByTestId('clear-all-filters')).toBeVisible()

    await expectSufficientContrast(page, [
      'data-testid="filter-summary-text"',
      'data-testid="filter-adjusted-message"',
      'data-testid="sort-chip-artist-az"',
      'data-testid="sort-chip-title-az"',
      'data-testid="decade-chip-2010s"',
      'data-testid="genre-chip-101"',
      'data-testid="clear-all-filters"',
    ])
  })

  test('library with an active format tag, closed and with the popover open', async ({ page }) => {
    await setupApiMocks(page, { tagAlbums: tagAlbumsResponse })
    await page.goto('/library?tag=sacd')
    await expect(page.getByTestId('tag-album-card')).toHaveCount(tagAlbumsResponse.albums.length)

    await expectSufficientContrast(page, [
      'data-testid="filter-summary-text"',
      'data-testid="tag-album-title"',
      'data-testid="tag-album-artist"',
      'data-testid="tag-album-year"',
      'data-testid="tag-albums-load-more"',
    ])

    await openFilterPopover(page)
    await expectSufficientContrast(page, [
      'data-testid="tag-chip-sacd"',
      'data-testid="tag-chip-hdcd"',
      'data-testid="clear-all-filters"',
    ])
  })

  test('settings that failed to load', async ({ page }) => {
    await setupApiMocks(page, {})
    await failRequest(page, '/api/config')
    await page.goto('/settings')
    await expect(page.getByTestId('settings-load-error')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="settings-load-error"'])
  })

  test('queue that failed to load', async ({ page }) => {
    await setupApiMocks(page, {})
    await failRequest(page, '/api/queue')
    await page.goto('/queue')
    await expect(page.getByTestId('queue-error')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="queue-error"'])
  })

  test('playlists and Tidal playlists that failed to load', async ({ page }) => {
    await setupApiMocks(page, {})
    await dropRequest(page, '/api/playlists')
    await dropRequest(page, '/api/tidal/playlists')
    await page.goto('/playlists')
    await expect(page.getByTestId('playlists-error')).toBeVisible()
    await expect(page.getByTestId('tidal-playlists-error')).toBeVisible()

    await expectSufficientContrast(page, [
      'data-testid="playlists-error"',
      'data-testid="tidal-playlists-error"',
    ])
  })

  test('search that failed', async ({ page }) => {
    await setupApiMocks(page, {})
    await failRequest(page, '/api/search')
    await page.goto('/')
    await page.getByTestId('search-input').fill('test')
    await page.getByTestId('search-input').press('Enter')
    const message = page.getByTestId('full-results-error').getByRole('paragraph')
    await expect(message).toBeVisible()

    await expectSufficientContrast(page, [await message.innerText()])
  })

  test('setup with players that failed to load', async ({ page }) => {
    await setupApiMocks(page, {})
    await failRequest(page, '/api/setup/players')
    await page.goto('/setup')
    await page.getByTestId('manual-host-input').fill('192.168.1.100')
    await page.getByTestId('proceed-to-player-button').click()
    await expect(page.getByTestId('players-error')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="players-error"'])
  })
})

describeInBothSchemes('WCAG AA Color Contrast on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('mini player with a failed pause', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatus })
    await failRequest(page, '/api/playback/pause')
    await page.goto('/library')
    await page.getByTestId('mini-player-playpause').click()
    await expect(page.getByTestId('mini-player-error')).toBeVisible()

    await expectSufficientContrast(page, ['data-testid="mini-player-error"'])
  })
})
