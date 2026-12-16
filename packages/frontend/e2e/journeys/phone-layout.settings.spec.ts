import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import {
  expectNoInnerHorizontalOverflow,
  expectVerticallyReachable,
  findVerticalScrollers,
} from '../helpers/phoneLayout.ts'

const HOST = 'music-server.local'
const PORT = '49152'
const MAC = 'aa:bb:cc:dd:ee:ff'
const MIN_FONT_PX = 16
const MIN_TARGET_PX = 44

const SIZED_TEST_IDS = [
  'lms-host-input',
  'lms-port-input',
  'lms-mac-input',
  'player-id-input',
  'fanart-key-input',
  'discogs-token-input',
  'language-select',
  'discover-button',
  'list-players-button',
  'run-setup-button',
] as const

const openGermanSettings = async (page: Page): Promise<void> => {
  await setupApiMocks(page, {
    config: {
      lmsHost: HOST,
      lmsPort: Number(PORT),
      playerId: MAC,
      language: 'de',
      personalRadioEnabled: true,
    },
  })
  await page.route('**/api/setup/discover', () => new Promise<void>(() => {}))
  await page.route('**/api/setup/players*', () => new Promise<void>(() => {}))
  await page.goto('/settings')
  await expect(page.getByTestId('discover-button')).toHaveText('Server suchen')
  await expect(page.getByTestId('list-players-button')).toHaveText('Player auflisten')
  await expect(page.getByTestId('lms-host-input')).toHaveValue(HOST)
  await expect(page.getByTestId('lms-port-input')).toHaveValue(PORT)
  await expect(page.getByTestId('player-id-input')).toHaveValue(MAC)
}

const expectNotClipped = async (input: Locator, label: string): Promise<void> => {
  const { scrollWidth, clientWidth } = await input.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }))
  expect(clientWidth, `${label} is rendered`).toBeGreaterThan(0)
  expect(scrollWidth, `${label} is clipped`).toBeLessThanOrEqual(clientWidth)
}

const expectRowValuesNotClipped = async (page: Page, state: string): Promise<void> => {
  await expectNotClipped(page.getByTestId('lms-host-input'), `host ${state}`)
  await expectNotClipped(page.getByTestId('lms-port-input'), `port ${state}`)
  await expectNotClipped(page.getByTestId('player-id-input'), `player id ${state}`)
}

const bottomOf = async (locator: Locator): Promise<number> =>
  await locator.evaluate((el) => el.getBoundingClientRect().bottom)

const showLoadingLabels = async (page: Page): Promise<void> => {
  await page.getByTestId('discover-button').click()
  await page.getByTestId('list-players-button').click()
  await expect(page.getByTestId('discover-button')).toHaveText('Netzwerk wird durchsucht…')
  await expect(page.getByTestId('list-players-button')).toHaveText('Wird geladen…')
}

const expectSameRow = async (page: Page, inputId: string, buttonId: string): Promise<void> => {
  const inputBottom = await bottomOf(page.getByTestId(inputId))
  const buttonBottom = await bottomOf(page.getByTestId(buttonId))
  expect(Math.abs(inputBottom - buttonBottom), `${buttonId} beside ${inputId}`).toBeLessThanOrEqual(
    1,
  )
}

test.describe('Settings on a 375px phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('every input and select renders at 16px or larger', async ({ page }) => {
    await openGermanSettings(page)

    const controls = await page
      .getByTestId('settings-view')
      .locator('input, select')
      .evaluateAll((elements) =>
        elements.map((el) => ({
          id: el.getAttribute('data-testid') ?? el.id,
          fontSize: Number.parseFloat(getComputedStyle(el).fontSize),
        })),
      )

    expect(controls.length).toBeGreaterThan(0)
    expect(controls.filter(({ fontSize }) => fontSize < MIN_FONT_PX)).toEqual([])
  })

  test('connection, player, language, credential and setup controls are at least 44px high', async ({
    page,
  }) => {
    await openGermanSettings(page)

    for (const testId of SIZED_TEST_IDS) {
      const height = await page
        .getByTestId(testId)
        .evaluate((el) => el.getBoundingClientRect().height)
      expect(height, testId).toBeGreaterThanOrEqual(MIN_TARGET_PX)
    }
  })

  test('host, port and player id are not clipped beside German labels', async ({ page }) => {
    await openGermanSettings(page)
    await expectRowValuesNotClipped(page, 'idle')

    await showLoadingLabels(page)
    await expectRowValuesNotClipped(page, 'loading')
  })

  test('only the discover button moves to its own line', async ({ page }) => {
    await openGermanSettings(page)

    await expectSameRow(page, 'lms-host-input', 'lms-port-input')
    await expectSameRow(page, 'player-id-input', 'list-players-button')
    const hostBottom = await bottomOf(page.getByTestId('lms-host-input'))
    const buttonTop = await page
      .getByTestId('discover-button')
      .evaluate((el) => el.getBoundingClientRect().top)
    expect(buttonTop).toBeGreaterThanOrEqual(hostBottom)
  })

  test('save, setup and version are reachable in the one vertical scroller', async ({ page }) => {
    await openGermanSettings(page)
    await expect(page.getByTestId('save-button')).toHaveText('Einstellungen speichern')
    await expect(page.getByTestId('run-setup-button')).toHaveText(
      'Setup-Assistent erneut ausführen',
    )

    for (const testId of ['save-button', 'run-setup-button', 'app-version']) {
      await expectVerticallyReachable(page, `[data-testid="${testId}"]`, 'settings')
    }
    expect(await findVerticalScrollers(page)).toEqual(['settings-view'])
    await expectNoInnerHorizontalOverflow(page, 'settings')
  })

  test('the settings scroller does not scroll sideways', async ({ page }) => {
    await openGermanSettings(page)
    const sidewaysOverflow = async (): Promise<number> =>
      await page.getByTestId('settings-view').evaluate((el) => el.scrollWidth - el.clientWidth)

    expect(await sidewaysOverflow()).toBe(0)
    await showLoadingLabels(page)
    expect(await sidewaysOverflow()).toBe(0)
  })
})

test.describe('Settings at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('both rows stay on a single line without clipping', async ({ page }) => {
    await openGermanSettings(page)
    for (const state of ['idle', 'loading']) {
      if (state === 'loading') {
        await showLoadingLabels(page)
      }
      await expectSameRow(page, 'lms-host-input', 'discover-button')
      await expectSameRow(page, 'player-id-input', 'list-players-button')
      await expectRowValuesNotClipped(page, state)
    }
  })
})
