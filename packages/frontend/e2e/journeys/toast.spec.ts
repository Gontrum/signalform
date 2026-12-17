import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { albumDetailResponse, playingStatusResponse } from '../helpers/fixtures.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const LONG_NAME = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
const ADDED = 'Zur Warteschlange hinzugefügt'

const tracks = Array.from({ length: 20 }, (_, index) => ({
  id: String(index + 1),
  trackNumber: index + 1,
  title: LONG_NAME,
  artist: LONG_NAME,
  duration: 240,
  url: `file:///music/${String(index + 1)}.flac`,
}))

const openGermanAlbum = async (page: Page): Promise<void> => {
  await setupApiMocks(page, {
    config: { language: 'de' },
    albumDetail: { ...albumDetailResponse, tracks },
    playbackStatus: playingStatusResponse,
  })
  await page.goto('/album/42')
  await expect(page.getByTestId('track-row')).toHaveCount(tracks.length)
}

const addTrack = async (page: Page): Promise<void> => {
  await page.getByTestId('track-row-menu').first().click()
  await page.getByTestId('queue-menu-add-to-end').click()
}

const settledBox = async (
  locator: Locator,
): Promise<{
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}> =>
  await locator.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished))
    const { left, right, top, bottom } = element.getBoundingClientRect()
    return { left, right, top, bottom }
  })

test.describe('Toast on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('sits above the mini player, which stays usable like the tab bar', async ({ page }) => {
    await openGermanAlbum(page)
    const scrollersBefore = await findVerticalScrollers(page)

    await addTrack(page)

    const toast = page.getByTestId('toast')
    await expect(toast).toHaveText(ADDED)
    await expect(toast).toBeInViewport({ ratio: 1 })
    const box = await settledBox(toast)
    const miniPlayer = await settledBox(page.getByTestId('mini-player'))
    expect(box.left).toBe(16)
    expect(box.right).toBe(375 - 16)
    expect(box.bottom).toBeLessThanOrEqual(miniPlayer.top)

    await page.getByTestId('mini-player-playpause').click({ trial: true })
    await page.getByTestId('bottom-nav-queue').click({ trial: true })
    await expectNoInnerHorizontalOverflow(page, 'album with toast')
    expect(await findVerticalScrollers(page)).toEqual(scrollersBefore)
  })

  test('a tap on a menu button under the toast adds that track', async ({ page }) => {
    await openGermanAlbum(page)
    let release = (): void => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const addedUrls: string[] = []
    await page.route('**/api/queue/add', async (route) => {
      const { trackUrl } = route.request().postDataJSON() as { readonly trackUrl: string }
      addedUrls.push(trackUrl)
      if (addedUrls.length > 1) {
        await held
      }
      await route.fulfill({ status: 204 })
    })
    await addTrack(page)
    const toast = page.getByTestId('toast')
    await expect(toast).toBeVisible()
    const box = await settledBox(toast)

    const covered = page.getByTestId('track-row-menu').nth(9)
    const before = await settledBox(covered)
    const distance = (before.top + before.bottom) / 2 - (box.top + box.bottom) / 2
    await page.getByTestId('album-detail-view').evaluate((element, by) => {
      element.scrollTop += by
    }, distance)
    const button = await settledBox(covered)
    const x = (button.left + button.right) / 2
    const y = (button.top + button.bottom) / 2
    expect(x).toBeGreaterThan(box.left)
    expect(x).toBeLessThan(box.right)
    expect(y).toBeGreaterThan(box.top)
    expect(y).toBeLessThan(box.bottom)

    await page.touchscreen.tap(x, y)
    await page.getByTestId('queue-menu-add-to-end').tap()

    await expect.poll(() => addedUrls).toEqual([tracks[0]?.url, tracks[9]?.url])
    await expect(toast).toBeVisible()
    release()
  })

  for (const { button, path, message } of [
    {
      button: 'personal-radio-button',
      path: '/api/personal-radio/start',
      message: 'Persönliches Radio konnte nicht gestartet werden',
    },
    {
      button: 'loved-radio-button',
      path: '/api/loved-radio/start',
      message: 'Lieblingstitel-Radio konnte nicht gestartet werden',
    },
  ]) {
    test(`shows the whole message when ${button} fails`, async ({ page }) => {
      await setupApiMocks(page, {
        config: { language: 'de', personalRadioEnabled: true, listenBrainzUsername: 'ada_lb' },
        playbackStatus: playingStatusResponse,
      })
      await page.route(`**${path}`, (route) => route.fulfill({ status: 503, json: {} }))
      await page.goto('/')

      await page.getByTestId(button).click()

      const toast = page.getByTestId('toast')
      await expect(toast).toHaveText(message)
      await expect(toast).toBeInViewport({ ratio: 1 })
      const box = await settledBox(toast)
      const miniPlayer = await settledBox(page.getByTestId('mini-player'))
      expect(box.bottom).toBeLessThanOrEqual(miniPlayer.top)
      const hiddenPx = await page
        .getByTestId('toast-message')
        .evaluate((element) => element.scrollHeight - element.clientHeight)
      expect(hiddenPx).toBe(0)
    })
  }

  test('appears and releases the button when the radio request is aborted', async ({ page }) => {
    await setupApiMocks(page, {
      config: { language: 'de', personalRadioEnabled: true, listenBrainzUsername: 'ada_lb' },
      playbackStatus: playingStatusResponse,
    })
    await page.route('**/api/personal-radio/start', (route) => route.abort())
    await page.goto('/')
    const button = page.getByTestId('personal-radio-button')

    await button.click()

    const toast = page.getByTestId('toast')
    await expect(toast).toHaveText('Persönliches Radio konnte nicht gestartet werden')
    await expect(toast).toBeInViewport({ ratio: 1 })
    await expect(button).toBeEnabled()
    await expect(button).toHaveAccessibleName('Persönliches Radio')
  })
})

test.describe('Toast on a desktop (1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('stays inside the left column', async ({ page }) => {
    await openGermanAlbum(page)
    const scrollersBefore = await findVerticalScrollers(page)

    await addTrack(page)

    const toast = page.getByTestId('toast')
    await expect(toast).toHaveText(ADDED)
    await expect(toast).toBeInViewport({ ratio: 1 })
    const box = await settledBox(toast)
    const leftPanel = await settledBox(page.getByTestId('left-panel'))
    expect(box.left).toBeGreaterThanOrEqual(leftPanel.left)
    expect(box.right).toBeLessThanOrEqual(leftPanel.right)
    expect(box.bottom).toBeLessThanOrEqual(leftPanel.bottom)

    await page.getByTestId('play-pause-button').click({ trial: true })
    await expectNoInnerHorizontalOverflow(page, 'album with toast')
    expect(await findVerticalScrollers(page)).toEqual(scrollersBefore)
  })

  test('disappears after 5 seconds', async ({ page }) => {
    await page.clock.install()
    await openGermanAlbum(page)
    await addTrack(page)
    const toast = page.getByTestId('toast')
    await expect(toast).toBeVisible()

    await page.clock.runFor(4000)
    await expect(toast).toBeVisible()
    await page.clock.runFor(1000)
    await expect(toast).toHaveCount(0)
  })

  test('a pointer resting on a toast without an action does not keep it open', async ({ page }) => {
    await page.clock.install()
    await openGermanAlbum(page)
    await addTrack(page)
    const toast = page.getByTestId('toast')
    const box = await settledBox(toast)

    await page.mouse.move((box.left + box.right) / 2, (box.top + box.bottom) / 2)
    await page.clock.runFor(4000)
    await expect(toast).toBeVisible()
    await page.clock.runFor(1000)
    await expect(toast).toHaveCount(0)
  })
})
