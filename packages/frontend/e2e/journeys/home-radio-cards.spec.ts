/**
 * Journey: the two radio cards on home
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  SELECTED_USER_STORAGE_KEY,
  listenBrainzConfig,
  listenBrainzUsersResponse,
  playingStatusResponse,
  recentlyAddedAlbumsResponse,
} from '../helpers/fixtures.ts'
import { setupApiMocks, type ApiMocks } from '../helpers/mockApi.ts'
import {
  expectNoInnerHorizontalOverflow,
  expectVerticallyReachable,
  findVerticalScrollers,
} from '../helpers/phoneLayout.ts'

const CARDS = [
  {
    testId: 'personal-radio-button',
    path: '/api/personal-radio/start',
    title: 'Persönliches Radio',
    description: 'Musik passend zu dem, was du hörst',
    started: { tracksAdded: 20, seedArtists: ['Nova Vale'] },
    error: 'Persönliches Radio konnte nicht gestartet werden',
  },
  {
    testId: 'loved-radio-button',
    path: '/api/loved-radio/start',
    title: 'Lieblingstitel-Radio',
    description: 'Deine Lieblingstitel in zufälliger Folge',
    started: { tracksAdded: 20 },
    error: 'Lieblingstitel-Radio konnte nicht gestartet werden',
  },
] as const

const HINT = 'radio-profile-listenbrainz-hint'
const MIN_TARGET_PX = 44

type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const boxOf = async (locator: Locator): Promise<Box> => {
  const box = await locator.boundingBox()
  if (box === null) {
    throw new Error('element has no box')
  }
  return box
}

const mockHome = async (page: Page, mocks: ApiMocks = {}): Promise<void> => {
  await setupApiMocks(page, {
    config: { ...listenBrainzConfig, language: 'de' },
    playbackStatus: playingStatusResponse,
    libraryAlbums: recentlyAddedAlbumsResponse,
    ...mocks,
  })
}

const openHome = async (page: Page): Promise<void> => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 2, name: 'Radio', exact: true })).toBeVisible()
  await expect(page.getByTestId('recently-added-album')).toHaveCount(
    recentlyAddedAlbumsResponse.albums.length,
  )
}

const cardBoxes = async (page: Page): Promise<readonly [Box, Box]> => [
  await boxOf(page.getByTestId(CARDS[0].testId)),
  await boxOf(page.getByTestId(CARDS[1].testId)),
]

const expectStacked = ([first, second]: readonly [Box, Box]): void => {
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
  expect(second.x).toBe(first.x)
  expect(second.width).toBe(first.width)
}

const expectSideBySide = ([first, second]: readonly [Box, Box]): void => {
  expect(second.x).toBeGreaterThanOrEqual(first.x + first.width)
  expect(second.y).toBe(first.y)
  expect(second.height).toBe(first.height)
}

const clippedTexts = async (card: Locator): Promise<readonly string[]> =>
  await card.evaluate((button) => {
    const outer = button.getBoundingClientRect()
    return [...button.querySelectorAll('[data-testid^="radio-card-"]')].flatMap((text) => {
      const range = document.createRange()
      range.selectNodeContents(text)
      const { left, right, top, bottom } = range.getBoundingClientRect()
      const isInside =
        left >= outer.left && right <= outer.right && top >= outer.top && bottom <= outer.bottom
      const isWhole = text.scrollWidth <= text.clientWidth && text.scrollHeight <= text.clientHeight
      return isInside && isWhole ? [] : [text.textContent.trim()]
    })
  })

const lineCount = async (text: Locator): Promise<number> =>
  await text.evaluate((element) => {
    const { height } = element.getBoundingClientRect()
    return Math.round(height / Number.parseFloat(getComputedStyle(element).lineHeight))
  })

for (const { width, height, expectArrangement } of [
  { width: 375, height: 812, expectArrangement: expectStacked },
  { width: 1280, height: 800, expectArrangement: expectSideBySide },
] as const) {
  const isPhone = width === 375

  test.describe(`radio cards on home at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } })

    test('both cards show title and description in full and can be reached', async ({ page }) => {
      await mockHome(page)
      await openHome(page)
      if (isPhone) {
        await expect(page.getByTestId('mini-player')).toBeVisible()
      }

      const boxes = await cardBoxes(page)
      expectArrangement(boxes)
      const row = await boxOf(page.getByTestId('recently-added'))
      const heading = await boxOf(page.getByRole('heading', { level: 2, name: 'Radio' }))
      expect(heading.y).toBeGreaterThanOrEqual(row.y + row.height)
      expect(boxes[0].y).toBeGreaterThanOrEqual(heading.y + heading.height)

      for (const [index, { testId, title, description }] of CARDS.entries()) {
        const card = page.getByTestId(testId)
        expect(boxes[index]?.height, testId).toBeGreaterThanOrEqual(MIN_TARGET_PX)
        await expect(card).toHaveAccessibleName(title)
        await expect(card).toHaveAccessibleDescription(description)
        expect(await clippedTexts(card), testId).toEqual([])
        expect(await lineCount(card.getByTestId('radio-card-title')), title).toBe(1)
        expect(await lineCount(card.getByTestId('radio-card-description')), description).toBe(1)
        await expectVerticallyReachable(page, `[data-testid="${testId}"]`, 'home')
        await card.scrollIntoViewIfNeeded()
        await expect(card).toBeInViewport({ ratio: 1 })
      }

      await expectNoInnerHorizontalOverflow(page, 'home with the radio cards')
      expect(
        (await findVerticalScrollers(page)).filter((testId) => testId !== 'right-panel'),
      ).toEqual(['search-home'])
    })

    for (const { testId, path, title, started, error } of CARDS) {
      test(`${testId} starts and keeps its size meanwhile`, async ({ page }) => {
        await mockHome(page)
        let release = (): void => {}
        const released = new Promise<void>((resolve) => {
          release = resolve
        })
        await page.route(`**${path}`, async (route) => {
          await released
          await route.fulfill({ json: started })
        })
        await openHome(page)
        const card = page.getByTestId(testId)
        await card.scrollIntoViewIfNeeded()
        const before = await cardBoxes(page)

        // The corner, not the text: the whole card is the target.
        await card.click({ position: { x: 4, y: 4 } })
        await expect(card).toBeDisabled()
        await expect(card).toHaveAccessibleName('Wird gestartet…')
        expect(await cardBoxes(page)).toEqual(before)

        release()
        await expect(card).toBeEnabled()
        await expect(card).toHaveAccessibleName(title)
        await expect(page.getByTestId('toast')).toHaveCount(0)
      })

      test(`${testId} reports a failed start in a toast`, async ({ page }) => {
        await mockHome(page)
        await page.route(`**${path}`, (route) => route.fulfill({ status: 503, json: {} }))
        await openHome(page)
        const card = page.getByTestId(testId)

        await card.click()

        await expect(page.getByTestId('toast')).toHaveText(error)
        await expect(page.getByTestId('toast')).toBeInViewport({ ratio: 1 })
        await expect(card).toBeEnabled()
        await expect(card).toHaveAccessibleName(title)
        await expect(page.getByTestId('radio-section')).not.toContainText(error)
      })
    }

    test('a profile without ListenBrainz sees the hint below the heading', async ({ page }) => {
      await page.addInitScript((key) => {
        window.localStorage.setItem(key, 'user-ben')
      }, SELECTED_USER_STORAGE_KEY)
      await mockHome(page, { users: listenBrainzUsersResponse })
      await openHome(page)

      const hint = page.getByTestId(HINT)
      await expect(hint).toHaveText(
        'Kein ListenBrainz-Account für dieses Profil. Wiedergaben werden nicht gescrobbelt, Loves und persönliches Radio sind nicht verfügbar.',
      )
      for (const { testId } of CARDS) {
        await expect(page.getByTestId(testId)).toHaveCount(0)
      }
      const heading = await boxOf(page.getByRole('heading', { level: 2, name: 'Radio' }))
      const hintBox = await boxOf(hint)
      expect(hintBox.x).toBe(heading.x)
      expect(hintBox.y).toBeGreaterThanOrEqual(heading.y + heading.height)
      await expect(hint).toHaveCSS('text-align', 'start')
      await expectVerticallyReachable(page, `[data-testid="${HINT}"]`, 'home with the hint')
      await expectNoInnerHorizontalOverflow(page, 'home with the hint')
    })
  })
}

for (const { width, expectArrangement } of [
  { width: 320, expectArrangement: expectStacked },
  { width: 639, expectArrangement: expectStacked },
  { width: 640, expectArrangement: expectSideBySide },
  { width: 768, expectArrangement: expectSideBySide },
  { width: 1024, expectArrangement: expectSideBySide },
] as const) {
  test(`the cards keep arrangement, text and size at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await mockHome(page)
    await page.route('**/api/*-radio/start', () => new Promise<void>(() => {}))
    await openHome(page)

    const before = await cardBoxes(page)
    expectArrangement(before)
    for (const { testId } of CARDS) {
      expect(await clippedTexts(page.getByTestId(testId)), testId).toEqual([])
    }
    await expectNoInnerHorizontalOverflow(page, `home at ${String(width)}px`)

    for (const { testId } of CARDS) {
      await page.getByTestId(testId).dispatchEvent('click')
      await expect(page.getByTestId(testId)).toHaveAccessibleName('Wird gestartet…')
    }
    expect(await cardBoxes(page)).toEqual(before)
  })
}
