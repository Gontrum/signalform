import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { listenBrainzConfig, playingStatusResponse } from '../helpers/fixtures.ts'
import {
  expectNoInnerHorizontalOverflow,
  expectVerticallyReachable,
  findVerticalScrollers,
} from '../helpers/phoneLayout.ts'

const LONG_WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
const QUEUED_COUNT = 5

const PROGRESS = '.progress-container'
const TRANSPORT = '[data-testid="playback-controls"]'
const VOLUME = '.volume-control'

const REACHABLE_SELECTORS = [
  '[data-testid="album-cover"]',
  '[data-testid="track-title"]',
  '[data-testid="track-artist"]',
  '[data-testid="track-album"]',
  '[data-testid="source-info"]',
  PROGRESS,
  '[data-testid="shuffle-button"]',
  '[data-testid="previous-button"]',
  '[data-testid="play-pause-button"]',
  '[data-testid="next-button"]',
  '[data-testid="repeat-button"]',
  '.mute-button',
  '.volume-slider',
  '[data-testid="sleep-timer-button"]',
  '[data-testid="love-button"]',
  '[data-testid="view-full-queue"]',
  ...Array.from(
    { length: QUEUED_COUNT },
    (_, index) => `[data-testid="queue-preview-item"]:nth-child(${String(index + 1)})`,
  ),
]

const openWithLongNames = async (page: Page, path: string): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    playbackStatus: {
      ...playingStatusResponse,
      currentTrack: {
        ...playingStatusResponse.currentTrack,
        title: LONG_WORD,
        artist: LONG_WORD,
        album: LONG_WORD,
      },
      queuePreview: Array.from({ length: QUEUED_COUNT }, (_, index) => ({
        id: `queued-${String(index + 1)}`,
        title: `${String(index + 1)} ${LONG_WORD}`,
        artist: LONG_WORD,
      })),
    },
  })
  await page.goto(path)
  await expect(page.getByTestId('view-full-queue')).toContainText('Als Nächstes')
  await expect(page.getByTestId('queue-preview-item')).toHaveCount(QUEUED_COUNT)
  await expect(page.getByTestId('love-button')).toBeVisible()
}

const edgesOf = async (
  locator: Locator,
): Promise<{ readonly top: number; readonly bottom: number; readonly width: number }> =>
  await locator.evaluate((element) => {
    const { top, bottom, width } = element.getBoundingClientRect()
    return { top, bottom, width }
  })

const expectNamesEllipsisedInsidePanel = async (page: Page): Promise<void> => {
  const panel = await page.getByTestId('now-playing-panel').evaluate((element) => {
    const box = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const left = box.left + element.clientLeft
    return {
      left: left + Number.parseFloat(style.paddingLeft),
      right: left + element.clientWidth - Number.parseFloat(style.paddingRight),
    }
  })

  for (const testid of ['track-artist', 'track-album']) {
    const button = page.getByTestId(testid)
    await expect(button).toHaveCSS('text-overflow', 'ellipsis')
    const name = await button.evaluate((element) => {
      const { left, right, height } = element.getBoundingClientRect()
      return { left, right, height, full: element.scrollWidth, shown: element.clientWidth }
    })
    expect(name.left, `${testid} left`).toBeGreaterThanOrEqual(panel.left - 0.5)
    expect(name.right, `${testid} right`).toBeLessThanOrEqual(panel.right + 0.5)
    expect(name.full, `${testid} is cut off`).toBeGreaterThan(name.shown)
    expect(name.height, `${testid} height`).toBeGreaterThanOrEqual(44)
  }
}

const MAX_TRANSPORT_SHIFT_PX = 44
const SKIP_FAILURE = 'Could not skip to next track - music server did not respond in time'

const failSkip = async (page: Page): Promise<void> => {
  await page.route(
    (url: URL) => url.pathname === '/api/playback/next',
    (route) =>
      route.fulfill({
        status: 503,
        json: { message: 'Music server did not respond in time. Please try again.' },
      }),
  )
}

const scrolledAncestors = async (locator: Locator): Promise<readonly string[]> =>
  await locator.evaluate((element) => {
    const collect = (node: Element | null): readonly string[] =>
      node === null
        ? []
        : [
            ...(node.scrollTop === 0
              ? []
              : [`${node.getAttribute('data-testid') ?? node.tagName}: ${String(node.scrollTop)}`]),
            ...collect(node.parentElement),
          ]
    return collect(element.parentElement)
  })

test.describe('Now Playing on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('every control and queued track is reachable in a single scroller', async ({ page }) => {
    await openWithLongNames(page, '/now-playing')
    await expect(page.getByTestId('now-playing-view').locator('h1')).toHaveText('Wiedergabe')

    expect(await findVerticalScrollers(page)).toEqual(['now-playing-scroller'])
    for (const selector of REACHABLE_SELECTORS) {
      await expectVerticallyReachable(page, selector, '/now-playing')
    }
    await expectNamesEllipsisedInsidePanel(page)
    await expectNoInnerHorizontalOverflow(page, '/now-playing')
  })

  test('the cover is large, and progress sits above transport above volume', async ({ page }) => {
    await openWithLongNames(page, '/now-playing')
    await expect(page.getByTestId('now-playing-view').locator('h1')).toHaveText('Wiedergabe')

    const cover = await edgesOf(page.getByTestId('album-cover'))
    const title = await edgesOf(page.getByTestId('track-title'))
    const progress = await edgesOf(page.locator(PROGRESS))
    const transport = await edgesOf(page.locator(TRANSPORT))
    const volume = await edgesOf(page.locator(VOLUME))

    expect(cover.width).toBeGreaterThan(250)
    expect(cover.bottom - cover.top).toBeCloseTo(cover.width, 0)
    expect(cover.bottom).toBeLessThanOrEqual(title.top)
    expect(title.bottom).toBeLessThanOrEqual(progress.top)
    expect(progress.bottom).toBeLessThanOrEqual(transport.top)
    expect(transport.bottom).toBeLessThanOrEqual(volume.top)
  })
})

test.describe('Now Playing panel on desktop (1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('long artist and album names are ellipsised inside the right column', async ({ page }) => {
    await openWithLongNames(page, '/')
    await expect(page.getByTestId('right-panel').getByTestId('now-playing-panel')).toBeVisible()

    await expectNamesEllipsisedInsidePanel(page)
    await expectNoInnerHorizontalOverflow(page, 'desktop now playing panel')
  })
})

for (const { name, path, width, height } of [
  { name: 'phone', path: '/now-playing', width: 375, height: 812 },
  { name: 'desktop', path: '/', width: 1280, height: 800 },
] as const) {
  test.describe(`Sleep timer menu (${name} ${String(width)}px)`, () => {
    test.use({ viewport: { width, height } })

    test('opens upwards with every entry unclipped and clickable', async ({ page }) => {
      await setupApiMocks(page, {
        config: listenBrainzConfig,
        playbackStatus: playingStatusResponse,
      })
      await page.goto(path)
      const trigger = page.getByTestId('sleep-timer-button')
      await trigger.click()

      const menu = page.getByTestId('sleep-timer-menu')
      await expect(menu).toBeInViewport({ ratio: 1 })
      expect((await edgesOf(menu)).bottom).toBeLessThanOrEqual((await edgesOf(trigger)).top)
      const entries = await menu.getByRole('menuitem').all()
      expect(entries).toHaveLength(4)
      for (const entry of entries) {
        await entry.click({ trial: true })
      }
    })
  })
}

for (const { name, path, width, height } of [
  { name: 'phone', path: '/now-playing', width: 375, height: 812 },
  { name: 'desktop', path: '/', width: 1280, height: 800 },
] as const) {
  test.describe(`Playback error (${name} ${String(width)}px)`, () => {
    test.use({ viewport: { width, height } })

    test('is fully visible above the progress bar without scrolling', async ({ page }) => {
      await openWithLongNames(page, path)
      await failSkip(page)
      const transport = page.locator(TRANSPORT)
      const transportTopBefore = (await edgesOf(transport)).top
      await page.getByTestId('next-button').click()

      const banner = page.getByTestId('playback-error')
      await expect(banner).toContainText(SKIP_FAILURE)
      await expect(banner).toBeInViewport({ ratio: 1 })
      const dismiss = banner.getByRole('button', { name: 'Ausblenden' })
      await expect(dismiss).toBeInViewport({ ratio: 1 })
      await expect(transport).toBeInViewport({ ratio: 1 })
      expect(await scrolledAncestors(banner)).toEqual([])

      const dismissBox = await dismiss.boundingBox()
      expect(dismissBox?.width).toBeGreaterThanOrEqual(44)
      expect(dismissBox?.height).toBeGreaterThanOrEqual(44)
      const shift = (await edgesOf(transport)).top - transportTopBefore
      expect(Math.abs(shift), 'transport row shift').toBeLessThanOrEqual(MAX_TRANSPORT_SHIFT_PX)

      const { top, bottom } = await edgesOf(banner)
      await expect(page.getByTestId('source-info')).toHaveCount(0)
      expect(top).toBeGreaterThanOrEqual((await edgesOf(page.getByTestId('track-album'))).bottom)
      expect(bottom).toBeLessThanOrEqual((await edgesOf(page.locator(PROGRESS))).top)
      await expectNoInnerHorizontalOverflow(page, `${name} with a playback error`)
    })
  })
}
