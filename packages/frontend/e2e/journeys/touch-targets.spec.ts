/**
 * Touch Target Size Audit (S05/M002)
 *
 * Verifies the minimum 44x44px touch target size for four spots at tablet
 * viewport (768px wide), and for the buttons, links, switches and text fields
 * of every phone screen listed in `appScreens` (375px wide).
 *
 * WCAG 2.5.5 / Apple HIG: minimum 44x44px for touch targets.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { openFilterPopover } from '../helpers/libraryFilters.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  listenBrainzConfig,
  playingStatusResponse,
  tagAlbumsResponse,
} from '../helpers/fixtures.ts'
import { appScreens, mockAppScreen, type AppScreen } from '../helpers/appScreens.ts'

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
    await openFilterPopover(page)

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

  test('the filter row and the open filter popover are at least 44x44px', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('library-decade-filter', '2010s')
    })
    await setupApiMocks(page, {})
    await page.goto('/library')
    await openFilterPopover(page)

    const controls = await measureControls(page)
    const filterControls = controls.filter(({ testid }) =>
      /^(filter-|library-search|sort-chip|decade-chip|genre-|clear-all)/.test(testid ?? ''),
    )

    expect(filterControls.map(({ testid }) => testid)).toEqual(
      expect.arrayContaining([
        'library-search-input',
        'filter-summary',
        'filter-summary-clear',
        'sort-chip-artist-az',
        'decade-chip-2010s',
        'genre-chip-101',
        'genre-filter-input',
        'clear-all-filters',
      ]),
    )
    expect(describeViolations(filterControls)).toEqual([])
  })

  test('the open filter popover with a format tag is at least 44x44px', async ({ page }) => {
    await setupApiMocks(page, { tagAlbums: tagAlbumsResponse })
    await page.goto('/library?tag=sacd')
    await openFilterPopover(page)

    const controls = await measureControls(page)
    const filterControls = controls.filter(({ testid }) =>
      /^(filter-|library-search|tag-|clear-all)/.test(testid ?? ''),
    )

    expect(filterControls.map(({ testid }) => testid)).toEqual(
      expect.arrayContaining([
        'library-search-input',
        'filter-summary',
        'filter-summary-clear',
        'tag-chip-sacd',
        'tag-chip-mobile-fidelity',
        'clear-all-filters',
        'tag-album-card',
        'tag-albums-load-more',
      ]),
    )
    expect(describeViolations(filterControls)).toEqual([])
  })
})

const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'select',
  '[role="switch"]',
  'textarea:not(.sr-only)',
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="hidden"], .sr-only)',
].join(', ')
const SUBPIXEL_TOLERANCE_PX = 0.1
const WHITE = 'rgb(255, 255, 255)'
const HERO_IMAGE_URL =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/%3E'

interface MeasuredControl {
  readonly testid: string | undefined
  readonly label: string
  readonly width: number
  readonly height: number
}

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

const setupDiscoverResponse = {
  servers: [
    { host: '192.168.178.39', port: 9000, name: 'Lyrion Music Server', version: '9.0.1' },
    { host: '192.168.178.44', port: 9000, name: 'Basement Server', version: '8.5.2' },
  ],
}

const setupPlayersResponse = {
  players: [
    { id: 'aa:bb:cc:dd:ee:01', name: 'Living Room', model: 'squeezelite', connected: true },
    { id: 'aa:bb:cc:dd:ee:02', name: 'Kitchen', model: 'squeezebox radio', connected: false },
  ],
}

const LONG_NAME = 'Lyrion Music Server in the basement'
const SHORT_OPTION_INDEX = 0
const WRAPPING_OPTION_INDEX = 1

const withLongSecondName = <T extends { readonly name: string }>(
  entries: readonly T[],
): readonly T[] =>
  entries.map((entry, index) =>
    index === WRAPPING_OPTION_INDEX ? { ...entry, name: LONG_NAME } : entry,
  )

interface OptionText {
  readonly lines: number
  readonly offCentrePx: number
}

const measureOptionText = async (option: Locator): Promise<OptionText> =>
  await option.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const texts = [...element.children].map((child) => child.getBoundingClientRect())
    const top = Math.min(...texts.map((text) => text.top))
    const bottom = Math.max(...texts.map((text) => text.bottom))
    return {
      lines: new Set(texts.map((text) => Math.round(text.top))).size,
      offCentrePx: Math.abs((top + bottom) / 2 - (box.top + box.bottom) / 2),
    }
  })

const expectDropdownOptionTargets = async (page: Page, testid: string): Promise<void> => {
  const options = page.getByTestId(testid)
  await expect(options).toHaveCount(2)

  const controls = (await measureControls(page)).filter((control) => control.testid === testid)
  expect.soft(controls, `${testid}: measured options`).toHaveLength(2)
  expect.soft(describeViolations(controls), `${testid}: too small`).toEqual([])

  const short = await measureOptionText(options.nth(SHORT_OPTION_INDEX))
  const wrapping = await measureOptionText(options.nth(WRAPPING_OPTION_INDEX))
  expect.soft(short.lines, `${testid}: short name lines`).toBe(1)
  expect.soft(wrapping.lines, `${testid}: long name lines`).toBe(2)
  expect.soft(short.offCentrePx, `${testid}: short name off centre`).toBeLessThanOrEqual(1)
  expect.soft(wrapping.offCentrePx, `${testid}: long name off centre`).toBeLessThanOrEqual(1)
}

const SETUP_INLINE_LINK_LABELS: readonly string[] = [
  'fanart.tv/profile',
  'discogs.com/settings/developers',
]

const expectSetupStepTargets = async (
  page: Page,
  stepName: string,
  expectedLabels: readonly string[],
): Promise<void> => {
  const controls = await measureControls(page)
  const blockControls = controls.filter(({ label }) => !SETUP_INLINE_LINK_LABELS.includes(label))

  expect
    .soft(
      controls.map(({ label }) => label),
      `${stepName}: measured controls`,
    )
    .toEqual(expect.arrayContaining([...expectedLabels]))
  expect.soft(describeViolations(blockControls), `${stepName}: too small`).toEqual([])
}

const openPhoneScreen = async (page: Page, screen: AppScreen): Promise<void> => {
  await mockAppScreen(page, screen)
  await page.goto(screen.path)
  await screen.open?.(page)
  for (const testid of screen.expectedTestIds) {
    await expect(page.getByTestId(testid).first()).toBeVisible()
  }
}

test.describe('Touch Target Sizes (phone 375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const screen of appScreens) {
    test(`controls on ${screen.name} are at least 44x44px`, async ({ page }) => {
      await openPhoneScreen(page, screen)
      const controls = await measureControls(page)

      const measuredTestIds = controls.map(({ testid }) => testid)
      expect(measuredTestIds).toEqual(expect.arrayContaining([...screen.expectedTestIds]))
      expect(describeViolations(controls)).toEqual([])
    })
  }

  test('the volume slider takes taps across 44px around its 4px track', async ({ page }) => {
    await setupApiMocks(page, { playbackStatus: playingStatusResponse })
    await page.goto('/now-playing')
    const slider = page.getByRole('slider', { name: 'Volume slider' })
    await expect(slider).toHaveValue('70')
    await expect(slider).toHaveCSS('height', '4px')
    await expect(slider).toHaveCSS('background-clip', 'content-box')
    await slider.scrollIntoViewIfNeeded()

    const { width, height } = await slider.evaluate((element) => {
      const box = element.getBoundingClientRect()
      return { width: box.width, height: box.height }
    })
    expect(height).toBeGreaterThanOrEqual(MIN_TARGET_PX)

    for (const { y, x, isExpected } of [
      { y: 2, x: width * 0.25, isExpected: (level: number) => level > 15 && level < 35 },
      { y: height - 2, x: width * 0.9, isExpected: (level: number) => level > 80 },
    ]) {
      await slider.click({ position: { x, y } })
      await expect
        .poll(async () => isExpected(Number(await slider.inputValue())), { message: `tap at ${y}` })
        .toBe(true)
    }
  })

  test('controls on /artist/unified with a photo are at least 44x44px', async ({ page }) => {
    const screen = appScreens.find(({ name }) => name === '/artist/unified')
    if (screen === undefined) {
      throw new Error('Unknown screen /artist/unified')
    }
    await openPhoneScreen(page, {
      ...screen,
      mocks: { ...screen.mocks, artistImages: { imageUrl: HERO_IMAGE_URL } },
    })
    await expect(page.getByTestId('artist-name')).toHaveCSS('color', WHITE)

    const controls = await measureControls(page)

    const measuredTestIds = controls.map(({ testid }) => testid)
    expect(measuredTestIds).toEqual(expect.arrayContaining([...screen.expectedTestIds]))
    expect(describeViolations(controls)).toEqual([])
  })

  test('the discovery slider in /settings takes taps across 44px', async ({ page }) => {
    await setupApiMocks(page, { config: listenBrainzConfig })
    await page.goto('/settings')
    const slider = page.getByTestId('discovery-slider')
    await expect(slider).toHaveValue('30')
    await slider.scrollIntoViewIfNeeded()

    const { width, height } = await slider.evaluate((element) => {
      const box = element.getBoundingClientRect()
      return { width: box.width, height: box.height }
    })
    expect(height).toBeGreaterThanOrEqual(MIN_TARGET_PX)

    for (const { y, x, isExpected } of [
      { y: 2, x: width * 0.75, isExpected: (level: number) => level > 65 && level < 85 },
      { y: height - 2, x: width * 0.1, isExpected: (level: number) => level < 20 },
    ]) {
      await slider.click({ position: { x, y } })
      await expect
        .poll(async () => isExpected(Number(await slider.inputValue())), { message: `tap at ${y}` })
        .toBe(true)
    }
  })

  test('server and player options in /settings are at least 44x44px', async ({ page }) => {
    await setupApiMocks(page, {
      setupDiscover: { servers: withLongSecondName(setupDiscoverResponse.servers) },
      setupPlayers: { players: withLongSecondName(setupPlayersResponse.players) },
    })
    await page.goto('/settings')

    await page.getByTestId('discover-button').click()
    await expectDropdownOptionTargets(page, 'server-option')

    await page.getByTestId('list-players-button').click()
    await expectDropdownOptionTargets(page, 'player-option')
  })

  test('controls in every setup step are at least 44x44px', async ({ page }) => {
    await setupApiMocks(page, {
      setupDiscover: setupDiscoverResponse,
      setupPlayers: setupPlayersResponse,
    })
    await page.goto('/setup')

    await expect(page.getByTestId('step-server')).toBeVisible()
    await expectSetupStepTargets(page, 'server step on arrival', [
      'scan-button',
      'manual-host-input',
      'manual-port-input',
      'proceed-to-player-button',
    ])

    await page.getByTestId('scan-button').click()
    await expect(page.getByTestId('discovered-server-item')).toHaveCount(
      setupDiscoverResponse.servers.length,
    )
    await expectSetupStepTargets(page, 'server step after scan', [
      'scan-button',
      'discovered-server-item',
      'manual-host-input',
      'manual-port-input',
      'proceed-to-player-button',
    ])

    await page.getByTestId('discovered-server-item').first().click()
    await page.getByTestId('proceed-to-player-button').click()
    await expect(page.getByTestId('player-item')).toHaveCount(setupPlayersResponse.players.length)
    await expectSetupStepTargets(page, 'player step', [
      'player-item',
      'Back',
      'proceed-to-keys-button',
    ])

    await page.getByTestId('player-item').first().click()
    await page.getByTestId('proceed-to-keys-button').click()
    await expect(page.getByTestId('step-keys')).toBeVisible()
    await expectSetupStepTargets(page, 'keys step', [
      ...SETUP_INLINE_LINK_LABELS,
      'fanart-key-input',
      'discogs-token-input',
      'skip-keys-button',
      'save-button',
    ])

    await page.getByTestId('save-button').click()
    await expect(page.getByTestId('step-done')).toBeVisible()
    await expectSetupStepTargets(page, 'done step', ['finish-button'])
  })
})
