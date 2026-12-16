/**
 * Journey: the queue row shows its state through the colour the browser computes
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { describeInBothSchemes, expectSufficientContrast } from '../helpers/contrast.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'

const TITLES = ['Airbag', 'Karma Police', 'Lucky', 'No Surprises', 'Let Down'] as const
const NORMAL_INDEX = 0
const CURRENT_INDEX = 1
const RADIO_INDEX = 3

const queue = {
  tracks: TITLES.map((title, index) => ({
    id: `queue-${index}`,
    position: index + 1,
    title,
    artist: 'Radiohead',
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
})
