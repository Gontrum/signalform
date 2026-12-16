import { test, expect } from '@playwright/test'
import {
  describeInBothSchemes,
  expectSufficientContrast,
  playingStatus,
} from '../helpers/contrast.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  listenBrainzConfig,
  radioQueueResponse,
  savedPlaylistsResponse,
  twoUsersResponse,
} from '../helpers/fixtures.ts'

const RADIO_TITLE = 'Harbour Lights'
const radioQueue = {
  ...radioQueueResponse,
  tracks: radioQueueResponse.tracks.map((track, index) =>
    index === 2 ? { ...track, title: RADIO_TITLE } : track,
  ),
  radioBoundaryIndex: 2,
}

const setupMocks = {
  setupDiscover: {
    servers: [{ host: '192.168.1.2', port: 9000, name: 'Living Room LMS', version: '9.0.0' }],
  },
  setupPlayers: {
    players: [
      { id: 'aa:bb', name: 'Kitchen', model: 'squeezelite', connected: true },
      { id: 'cc:dd', name: 'Bathroom', model: 'boom', connected: false },
    ],
  },
}

describeInBothSchemes('WCAG AA Color Contrast of the app chrome', (colours) => {
  test.use({ viewport: { width: 1280, height: 1200 } })

  test('main nav with the active tab', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/library')
    await expect(page.getByTestId('nav-library')).toHaveAttribute('aria-current', 'page')

    await expectSufficientContrast(page, [
      'Signalform</p>',
      'data-testid="brand-motto"',
      'data-testid="nav-search"',
      'data-testid="nav-library"',
      'data-testid="nav-queue"',
      'data-testid="nav-settings"',
    ])
  })

  test('toast with an undo action', async ({ page }) => {
    // Only a track with a url can be restored.
    const tracks = radioQueue.tracks.map((track) => ({ ...track, url: `file:///${track.id}.flac` }))
    await setupApiMocks(page, { queue: { ...radioQueue, tracks } })
    await page.route('**/api/queue/remove', (route) =>
      route.fulfill({ json: { ...radioQueue, tracks: tracks.slice(0, 2) } }),
    )
    await page.goto('/queue')
    await page.getByTestId('queue-track-remove').last().click()
    await expect(page.getByTestId('toast-action')).toBeVisible()

    await expectSufficientContrast(page, [
      'data-testid="toast-message"',
      'data-testid="toast-action"',
    ])
  })

  test('queue with the running track and radio rows', async ({ page }) => {
    await setupApiMocks(page, { queue: radioQueue })
    await page.goto('/queue')
    const current = page.locator('[data-testid="queue-track"][data-current="true"]')
    await expect(current).toHaveCSS('background-color', colours.accentTint)

    await expectSufficientContrast(page, ['Pre-Radio Track 1', 'Artist A', RADIO_TITLE, 'Artist C'])
  })

  test('queue with a selected radio row', async ({ page }) => {
    await setupApiMocks(page, { queue: radioQueue })
    await page.goto('/queue')
    await page.getByTestId('queue-menu').click()
    await page.getByTestId('queue-select-mode-toggle').click()
    const radioRow = page.getByTestId('queue-track').nth(2)
    await radioRow.getByRole('checkbox').check()

    await expectSufficientContrast(page, [RADIO_TITLE, 'Artist C', '(1)'])
  })

  for (const source of ['paste', 'discovery'] as const) {
    test(`playlist import with the ${source} radio selected`, async ({ page }) => {
      await setupApiMocks(page, { playlists: savedPlaylistsResponse })
      await page.goto('/playlists')
      await page.getByTestId('playlist-import-toggle').click()
      await page.locator(`label[for="playlist-import-source-${source}"]`).click()
      await expect(page.getByTestId(`playlist-import-source-${source}`)).toBeChecked()

      await expectSufficientContrast(page, ['Paste a list', 'Discover</span>'])
    })
  }

  test('now playing with a lossy quality badge', async ({ page }) => {
    const audioQuality = { format: 'MP3', bitrate: 320000, sampleRate: 44100, lossless: false }
    await setupApiMocks(page, {
      playbackStatus: {
        ...playingStatus,
        currentTrack: { ...playingStatus.currentTrack, audioQuality },
      },
    })
    await page.goto('/now-playing')
    await expect(page.getByTestId('quality-badge')).toHaveText('MP3 320')

    await expectSufficientContrast(page, ['MP3 320'])
  })

  test('user select dialog', async ({ page }) => {
    await setupApiMocks(page, { users: twoUsersResponse })
    await page.goto('/')
    await expect(page.getByTestId('user-select-option')).toHaveCount(2)

    await expectSufficientContrast(page, ['id="user-select-title"', 'Ada', 'Ben'])
  })

  test('setup wizard, every step', async ({ page }) => {
    await setupApiMocks(page, setupMocks)
    await page.goto('/setup')
    await page.getByTestId('scan-button').click()
    const server = page.getByTestId('discovered-server-item')
    await server.click()
    await expectSufficientContrast(page, [
      'Initial setup',
      'Living Room LMS',
      '192.168.1.2:9000',
      'for="setup-manual-host"',
      'data-testid="proceed-to-player-button"',
    ])

    await page.getByTestId('proceed-to-player-button').click()
    await page.getByTestId('player-item').first().click()
    await expectSufficientContrast(page, [
      'Kitchen',
      'squeezelite',
      'Bathroom',
      'data-testid="player-online-badge"',
      'data-testid="proceed-to-keys-button"',
    ])

    await page.getByTestId('proceed-to-keys-button').click()
    await expect(page.getByTestId('step-keys')).toBeVisible()
    await expectSufficientContrast(page, [
      'for="setup-fanart-key"',
      'fanart.tv/profile</a>',
      'data-testid="skip-keys-button"',
      '>Save configuration</span>',
    ])

    await page.getByTestId('skip-keys-button').click()
    await expect(page.getByTestId('step-done')).toBeVisible()
    await expectSufficientContrast(page, [
      'data-testid="setup-done-message"',
      'data-testid="finish-button"',
    ])
  })
})

describeInBothSchemes('WCAG AA Color Contrast of the phone chrome', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('mini player and bottom nav', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatus, config: listenBrainzConfig })
    await page.goto('/library')
    await expect(page.getByTestId('mini-player')).toBeVisible()

    await expectSufficientContrast(page, [
      'data-testid="mini-player-title"',
      'data-testid="mini-player-artist"',
      '>Search</span>',
      '>Library</span>',
      '>Queue</span>',
      '>Settings</span>',
    ])
  })

  test('filter sheet with an active filter', async ({ page }) => {
    await setupApiMocks(page, {})
    await page.goto('/library')
    await page.getByTestId('filter-summary').click()
    await expect(page.getByTestId('bottom-sheet')).toBeVisible()
    await page.getByTestId('decade-chip-2020s').click()
    await expect(page.getByTestId('clear-all-filters')).toBeVisible()

    await expectSufficientContrast(page, [
      'Sort &amp; filter',
      'data-testid="sort-chip-artist-az"',
      'data-testid="sort-chip-title-az"',
      'data-testid="decade-chip-2020s"',
      'data-testid="genre-chip-101"',
      'data-testid="tag-chip-sacd"',
      'data-testid="clear-all-filters"',
    ])
  })
})
