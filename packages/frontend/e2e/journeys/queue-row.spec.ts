/**
 * Journey: the queue row — geometry, accessible names, selection and dragging
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { captureRequest, setupApiMocks } from '../helpers/mockApi.ts'
import { defaultConfigResponse } from '../helpers/fixtures.ts'
import { expectNoInnerHorizontalOverflow } from '../helpers/phoneLayout.ts'

const PHONE = { width: 375, height: 812 }
const DESKTOP = { width: 1280, height: 800 }
const TARGET_PX = 44
const MIN_GAP_PX = 8
const CURRENT_INDEX = 1
const RADIO_INDEX = 4
const LONG_SUFFIX = ' (2011 Remastered Version, 50th Anniversary Deluxe Box Set Edition)'

const flac = {
  format: 'FLAC' as const,
  bitrate: 1411200,
  bitDepth: 16,
  sampleRate: 44100,
  lossless: true,
}
const sources = ['local', 'tidal', 'qobuz'] as const

const makeQueue = (titleSuffix = '') => ({
  tracks: ['Airbag', 'Karma Police', 'Lucky', 'Electioneering', 'No Surprises', 'Let Down'].map(
    (title, index) => ({
      id: `queue-${index}`,
      position: index + 1,
      title: `${title}${titleSuffix}`,
      artist: `Radiohead${titleSuffix}`,
      album: 'OK Computer',
      duration: 261,
      isCurrent: index === CURRENT_INDEX,
      addedBy: index >= RADIO_INDEX ? ('radio' as const) : ('user' as const),
      source: sources[index % sources.length],
      audioQuality: flac,
    }),
  ),
  radioModeActive: true,
  radioBoundaryIndex: RADIO_INDEX,
})

type Box = NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>

const boxOf = async (locator: Locator): Promise<Box> => {
  const box = await locator.boundingBox()
  if (box === null) {
    throw new Error('Element has no box')
  }
  return box
}

const openQueue = async (
  page: Page,
  { titleSuffix = '', language = 'en' as 'en' | 'de' } = {},
): Promise<void> => {
  await setupApiMocks(page, {
    queue: makeQueue(titleSuffix),
    config: { ...defaultConfigResponse, language },
  })
  await page.goto('/queue')
  await expect(page.getByTestId('queue-track')).toHaveCount(6)
}

const selectLabels = (page: Page): Locator => page.getByTestId('queue-track').locator('label')

const enterSelectMode = async (page: Page): Promise<void> => {
  await page.getByTestId('queue-menu').click()
  await page.getByTestId('queue-select-mode-toggle').click()
  await expect(selectLabels(page)).toHaveCount(6)
}

const expectTargetSize = (box: Box, label: string): void => {
  expect(box.width, `${label} width`).toBeCloseTo(TARGET_PX, 1)
  expect(box.height, `${label} height`).toBeCloseTo(TARGET_PX, 1)
}

const titleXs = async (page: Page): Promise<readonly number[]> =>
  await page
    .getByTestId('queue-track-jump')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().x))

const expectNoHorizontalOverflow = async (page: Page): Promise<void> => {
  const list = page.getByTestId('queue-track-list')
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)

  const { right } = await list.evaluate((el) => ({ right: el.getBoundingClientRect().right }))
  for (const row of await page.getByTestId('queue-track').all()) {
    const last = await boxOf(row.locator(':scope > div').last().locator(':scope > *').last())
    expect(last.x + last.width).toBeLessThanOrEqual(right)
  }
}

for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`Queue row at ${viewport.width}px`, () => {
    test.use({ viewport })

    test('handle and remove are 44x44 and sit on opposite sides of the title', async ({ page }) => {
      await openQueue(page)

      for (const row of await page.getByTestId('queue-track').all()) {
        const handle = await boxOf(row.getByTestId('queue-track-reorder'))
        const title = await boxOf(row.getByTestId('queue-track-jump'))
        const remove = await boxOf(row.getByTestId('queue-track-remove'))

        expectTargetSize(handle, 'handle')
        expectTargetSize(remove, 'remove')
        expect(title.x).toBeGreaterThanOrEqual(handle.x + handle.width)
        expect(remove.x).toBeGreaterThanOrEqual(title.x + title.width)
        expect(remove.x - (handle.x + handle.width)).toBeGreaterThanOrEqual(MIN_GAP_PX)
      }
    })

    test('the title keeps its place when select mode is toggled', async ({ page }) => {
      await openQueue(page)
      const before = await titleXs(page)

      await enterSelectMode(page)
      expect(await titleXs(page)).toEqual(before)
      for (const label of await selectLabels(page).all()) {
        expectTargetSize(await boxOf(label), 'checkbox label')
      }
    })

    test('very long titles do not overflow in either mode', async ({ page }) => {
      await openQueue(page, { titleSuffix: LONG_SUFFIX })
      await expectNoHorizontalOverflow(page)

      await enterSelectMode(page)
      await expectNoHorizontalOverflow(page)
    })

    test('dragging the handle with the mouse reorders the track', async ({ page }) => {
      await openQueue(page)
      const handle = await boxOf(page.getByTestId('queue-track-reorder').nth(0))
      const x = handle.x + handle.width / 2

      await page.mouse.move(x, handle.y + handle.height / 2)
      await page.mouse.down()
      await expect(page.getByTestId('queue-drag-state')).toBeVisible()
      const target = await boxOf(page.getByTestId('queue-track').nth(2))
      await page.mouse.move(x, target.y + target.height - 8, { steps: 8 })
      await expect(
        page.getByTestId('queue-track').nth(2).getByTestId('queue-drop-line-after'),
      ).toBeVisible()
      if (viewport === DESKTOP) {
        const overlay = await boxOf(page.getByTestId('queue-drag-overlay'))
        expect(overlay.x).toBeGreaterThanOrEqual(0)
      }

      const request = captureRequest(page, '/api/queue/reorder')
      await page.mouse.up()
      expect((await request).postDataJSON()).toEqual({ fromIndex: 0, toIndex: 2 })
    })
  })
}

test.describe('Queue row details on a phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })

  test('hides the quality badge and the position number', async ({ page }) => {
    await openQueue(page)

    await expect(page.getByTestId('quality-badge')).toHaveCount(6)
    await expect(page.getByTestId('quality-badge').filter({ visible: true })).toHaveCount(0)
    await expect(page.getByTestId('queue-track-position').filter({ visible: true })).toHaveCount(0)
  })

  test('a tap beside the checkbox toggles the track exactly once', async ({ page }) => {
    await openQueue(page)
    await enterSelectMode(page)
    const label = selectLabels(page).nth(2)
    const checkbox = label.getByRole('checkbox')

    await label.tap({ position: { x: 4, y: 4 } })
    await expect(checkbox).toBeChecked()
    await label.tap({ position: { x: 4, y: 4 } })
    await expect(checkbox).not.toBeChecked()
    await checkbox.tap()
    await expect(checkbox).toBeChecked()
  })

  test('a failed removal is reported in German without overflow', async ({ page }) => {
    await openQueue(page, { titleSuffix: LONG_SUFFIX, language: 'de' })
    await page.route('**/api/queue/remove', async (route) => {
      await route.fulfill({
        status: 503,
        json: {
          message:
            'Cannot connect to music server. Please check that Lyrion Music Server is running.',
        },
      })
    })

    await page.getByTestId('queue-track-remove').nth(2).tap()

    const banner = page.getByTestId('queue-mutation-error')
    await expect(banner).toHaveText('Entfernen: Server nicht erreichbar')
    await expect(banner).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('queue-track')).toHaveCount(6)
    expect(await banner.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await expectNoHorizontalOverflow(page)
    await expectNoInnerHorizontalOverflow(page, 'queue with removal error')
  })

  for (const { language, name } of [
    { language: 'en', name: 'Karma Police Now Playing Radiohead · 4:21' },
    { language: 'de', name: 'Karma Police Läuft gerade Radiohead · 4:21' },
  ] as const) {
    test(`the current row is named in full in ${language}`, async ({ page }) => {
      await openQueue(page, { language })

      await expect(page.getByTestId('queue-track-jump').nth(CURRENT_INDEX)).toHaveAccessibleName(
        name,
      )
    })
  }
})

test.describe('Queue row details on a desktop', () => {
  test.use({ viewport: DESKTOP })

  test('shows the quality badge and the position number in both modes', async ({ page }) => {
    await openQueue(page)
    const badges = page.getByTestId('quality-badge').filter({ visible: true })
    const positions = page.getByTestId('queue-track-position').filter({ visible: true })

    await expect(badges).toHaveCount(6)
    await expect(positions).toHaveText(['1', '2', '3', '4', '5', '6'])

    await enterSelectMode(page)
    await expect(badges).toHaveCount(6)
    await expect(positions).toHaveText(['1', '2', '3', '4', '5', '6'])
  })
})
