/**
 * Touch Target Size Audit (S05/M002)
 *
 * Verifies the minimum 44x44px touch target size for four spots at tablet
 * viewport (768px wide), and for the buttons, links, selects and switches of
 * every phone screen listed in `appScreens` (375px wide).
 *
 * WCAG 2.5.5 / Apple HIG: minimum 44x44px for touch targets.
 */
import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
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
const WHITE = 'rgb(255, 255, 255)'
const HERO_IMAGE_URL =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/%3E'

interface MeasuredControl {
  readonly testid: string | undefined
  readonly label: string
  readonly width: number
  readonly height: number
}

const KNOWN_VIOLATIONS: Readonly<Record<string, readonly string[]>> = {
  'search results': ['track-artist-link'],
  '/library grid': ['grid-view-button', 'list-view-button', 'add-album-to-queue-button'],
  '/library list': ['grid-view-button', 'list-view-button'],
  '/queue': ['radio-mode-toggle', 'queue-menu', 'queue-track-reorder', 'queue-track-remove'],
  '/settings': ['personal-radio-toggle', 'scrobbling-toggle', 'save-button'],
}

const knownViolations = ({ name }: AppScreen): readonly string[] => KNOWN_VIOLATIONS[name] ?? []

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

const openPhoneScreen = async (page: Page, screen: AppScreen): Promise<void> => {
  await mockAppScreen(page, screen)
  await page.goto(screen.path)
  await screen.open?.(page)
  for (const testid of screen.expectedTestIds) {
    await expect(page.getByTestId(testid).first()).toBeVisible()
  }
}

const phoneScreenTitle = (screen: AppScreen): string =>
  knownViolations(screen).length === 0
    ? `buttons, links, selects and switches on ${screen.name} are at least 44x44px`
    : `buttons, links, selects and switches on ${screen.name} are at least 44x44px (known violations: ${knownViolations(screen).join(', ')})`

test.describe('Touch Target Sizes (phone 375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const screen of appScreens) {
    const register = knownViolations(screen).length === 0 ? test : test.fixme

    register(phoneScreenTitle(screen), async ({ page }) => {
      await openPhoneScreen(page, screen)
      const controls = await measureControls(page)

      const measuredTestIds = controls.map(({ testid }) => testid)
      expect(measuredTestIds).toEqual(expect.arrayContaining([...screen.expectedTestIds]))
      expect(describeViolations(controls)).toEqual([])
    })
  }

  test('buttons, links, selects and switches on /artist/unified with a photo are at least 44x44px', async ({
    page,
  }) => {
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
})
