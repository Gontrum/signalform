import { test, expect, type Locator, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const LONG_NAME = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
const TRACK_COUNT = 40
const REMOVED_INDEX = 20
const REMOVED_TITLE = `${String(REMOVED_INDEX + 1)} ${LONG_NAME}`

type QueueEntry = { readonly id: string; readonly title: string; readonly url: string }

const entries: readonly QueueEntry[] = Array.from({ length: TRACK_COUNT }, (_, index) => ({
  id: `queue-${String(index + 1)}`,
  title: `${String(index + 1)} ${LONG_NAME}`,
  url: `file:///music/${String(index + 1)}.flac`,
}))

const toSnapshot = (queue: readonly QueueEntry[]) => ({
  tracks: queue.map((entry, index) => ({
    ...entry,
    position: index + 1,
    artist: LONG_NAME,
    album: LONG_NAME,
    duration: 240,
    isCurrent: index === 0,
    addedBy: 'user' as const,
    source: 'local' as const,
  })),
  radioModeActive: false,
  radioBoundaryIndex: null,
})

const openScrolledGermanQueue = async (
  page: Page,
): Promise<{ readonly restores: readonly unknown[] }> => {
  const restores: unknown[] = []
  let queue = entries
  await setupApiMocks(page, { config: { language: 'de' }, queue: toSnapshot(entries) })
  await page.route('**/api/queue/remove', async (route) => {
    const { trackIndex } = route.request().postDataJSON() as { readonly trackIndex: number }
    queue = queue.filter((_, index) => index !== trackIndex)
    await route.fulfill({ json: toSnapshot(queue) })
  })
  await page.route('**/api/queue/restore', async (route) => {
    const body = route.request().postDataJSON() as {
      readonly trackUrl: string
      readonly trackIndex: number
    }
    restores.push(body)
    const restored = entries.filter((entry) => entry.url === body.trackUrl)
    queue = [...queue.slice(0, body.trackIndex), ...restored, ...queue.slice(body.trackIndex)]
    await route.fulfill({ json: toSnapshot(queue) })
  })
  await page.goto('/queue')
  await expect(page.getByTestId('queue-track')).toHaveCount(TRACK_COUNT)
  await rowAt(page, REMOVED_INDEX).evaluate((row) => {
    row.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  return { restores }
}

const rowAt = (page: Page, index: number): Locator => page.getByTestId('queue-track').nth(index)

const removeButtonAt = (page: Page, index: number): Locator =>
  rowAt(page, index).getByTestId('queue-track-remove')

const scrollTopOf = async (page: Page): Promise<number> =>
  await page.getByTestId('queue-track-list').evaluate((list) => list.scrollTop)

for (const { width, height, isPhone } of [
  { width: 375, height: 812, isPhone: true },
  { width: 1280, height: 800, isPhone: false },
]) {
  test.describe(`Undo of a queue removal at ${String(width)}px`, () => {
    test.use({ viewport: { width, height }, hasTouch: isPhone, isMobile: isPhone })

    test('brings the track back to its place without moving the list', async ({ page }) => {
      const { restores } = await openScrolledGermanQueue(page)
      const scrollersBefore = await findVerticalScrollers(page)
      const scrollTop = await scrollTopOf(page)
      expect(scrollTop).toBeGreaterThan(0)

      await removeButtonAt(page, REMOVED_INDEX).click()

      const toast = page.getByTestId('toast')
      await expect(page.getByTestId('toast-message')).toHaveText('Aus Warteschlange entfernt')
      await expect(page.getByTestId('toast-action')).toHaveText('Rückgängig')
      await expect(toast).toBeInViewport({ ratio: 1 })
      await expect(page.getByTestId('queue-track')).toHaveCount(TRACK_COUNT - 1)
      await expectNoInnerHorizontalOverflow(page, 'queue with undo toast')
      expect(await findVerticalScrollers(page)).toEqual(scrollersBefore)
      expect(await scrollTopOf(page)).toBe(scrollTop)

      const action = page.getByTestId('toast-action')
      await (isPhone ? action.tap() : action.click())

      await expect(page.getByTestId('queue-track')).toHaveCount(TRACK_COUNT)
      await expect(rowAt(page, REMOVED_INDEX)).toContainText(REMOVED_TITLE)
      await expect(toast).toHaveCount(0)
      await expect(removeButtonAt(page, REMOVED_INDEX)).toBeFocused()
      expect(await scrollTopOf(page)).toBe(scrollTop)
      expect(restores).toEqual([
        { trackUrl: entries[REMOVED_INDEX]?.url, trackIndex: REMOVED_INDEX },
      ])
    })

    test('returns the keyboard to the restored row', async ({ page }) => {
      await openScrolledGermanQueue(page)
      const scrollTop = await scrollTopOf(page)
      await removeButtonAt(page, REMOVED_INDEX).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('queue-track')).toHaveCount(TRACK_COUNT - 1)

      await page.getByTestId('toast-action').focus()
      await page.keyboard.press('Enter')

      await expect(rowAt(page, REMOVED_INDEX)).toContainText(REMOVED_TITLE)
      await expect(removeButtonAt(page, REMOVED_INDEX)).toBeFocused()
      await expect(removeButtonAt(page, REMOVED_INDEX)).toHaveAccessibleName(
        `${REMOVED_TITLE} aus Warteschlange entfernen`,
      )
      expect(await scrollTopOf(page)).toBe(scrollTop)
    })
  })
}
