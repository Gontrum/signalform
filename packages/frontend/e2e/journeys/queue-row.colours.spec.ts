/**
 * Journey: the queue row shows its state through the colour the browser computes
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { describeInBothSchemes, expectSufficientContrast } from '../helpers/contrast.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'

const TITLES = ['Airbag', 'Karma Police', 'Lucky', 'No Surprises', 'Let Down'] as const
const TRANSPARENT = 'rgba(0, 0, 0, 0)'
const NORMAL_INDEX = 0
const CURRENT_INDEX = 1
const RADIO_INDEX = 3
const OTHER_RADIO_INDEX = 4

const queue = {
  tracks: TITLES.map((title, index) => ({
    id: `queue-${index}`,
    position: index + 1,
    title,
    artist: `Artist ${String(index + 1)}`,
    album: 'OK Computer',
    duration: 261,
    isCurrent: index === CURRENT_INDEX,
    addedBy: index >= RADIO_INDEX ? ('radio' as const) : ('user' as const),
    source: 'local' as const,
  })),
  radioModeActive: true,
  radioBoundaryIndex: RADIO_INDEX,
}

const rowAt = (page: Page, index: number): Locator => page.getByTestId('queue-track').nth(index)

const titleAt = (page: Page, index: number): Locator =>
  rowAt(page, index).getByText(TITLES[index] ?? '', { exact: true })

const moveMouseTo = async (page: Page, target: Locator): Promise<void> => {
  const box = await target.boundingBox()
  if (box === null) {
    throw new Error('Element has no box')
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
}

describeInBothSchemes('Queue row colours', (colours) => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page, { queue })
    await page.goto('/queue')
    await expect(page.getByTestId('queue-track')).toHaveCount(TITLES.length)
  })

  test('only the title of the current track is blue', async ({ page }) => {
    await expect(rowAt(page, CURRENT_INDEX)).toHaveAttribute('data-current', 'true')
    await expect(titleAt(page, CURRENT_INDEX)).toHaveCSS('color', colours.accentStrong)
    await expect(titleAt(page, NORMAL_INDEX)).toHaveCSS('color', colours.text)
    await expect(titleAt(page, RADIO_INDEX)).toHaveCSS('color', colours.text)

    await expectSufficientContrast(page, TITLES)
  })

  test('a radio row swaps its radio tint for the drop tint while it is the target', async ({
    page,
  }) => {
    const handle = rowAt(page, NORMAL_INDEX).getByTestId('queue-track-reorder')
    const radioRow = rowAt(page, RADIO_INDEX)
    const otherRadioRow = rowAt(page, OTHER_RADIO_INDEX)
    await expect(radioRow).toHaveCSS('background-color', colours.radioTint)

    await moveMouseTo(page, handle)
    await page.mouse.down()
    await moveMouseTo(page, radioRow)
    await expect(radioRow).toHaveAttribute('data-drop-target', 'true')
    await expect(radioRow).toHaveCSS('background-color', colours.accentTint)
    await expect(otherRadioRow).toHaveCSS('background-color', colours.radioTint)

    await moveMouseTo(page, otherRadioRow)
    await expect(otherRadioRow).toHaveAttribute('data-drop-target', 'true')
    await expect(otherRadioRow).toHaveCSS('background-color', colours.accentTint)
    await expect(radioRow).toHaveCSS('background-color', colours.radioTint)

    // Dropping a row on itself reorders nothing, so no request outlives the test.
    await moveMouseTo(page, handle)
    await page.mouse.up()
    await expect(page.getByTestId('queue-drag-state')).toHaveCount(0)
  })

  test('hovering the current row deepens its blue instead of greying it', async ({ page }) => {
    const currentJump = rowAt(page, CURRENT_INDEX).getByTestId('queue-track-jump')
    const normalJump = rowAt(page, NORMAL_INDEX).getByTestId('queue-track-jump')
    await expect(currentJump).toHaveCSS('background-color', TRANSPARENT)

    await normalJump.hover()
    await expect(normalJump).toHaveCSS('background-color', colours.surfaceHover)

    await currentJump.hover()
    await expect(currentJump).toHaveCSS('background-color', colours.accentTintStrong)

    await expectSufficientContrast(page, [TITLES[CURRENT_INDEX], 'Artist 2 · 4:21'], currentJump)
    await expect(currentJump).toHaveCSS('background-color', colours.accentTintStrong)
  })
})
