import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks } from '../helpers/mockApi.ts'
import { tagAlbumsResponse } from '../helpers/fixtures.ts'
import { expectNoInnerHorizontalOverflow, findVerticalScrollers } from '../helpers/phoneLayout.ts'

const openFailedTag = async (page: Page): Promise<void> => {
  await setupApiMocks(page, { config: { language: 'de' }, tagAlbums: tagAlbumsResponse })
  await page.route(
    (url: URL) => url.pathname === '/api/tags/discogs/albums',
    async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Discogs unreachable', code: 'DISCOGS_UNREACHABLE' }),
      })
    },
    { times: 1 },
  )
  await page.goto('/?tag=sacd')
}

const expectRetryVisibleWithoutScrolling = async (page: Page): Promise<void> => {
  const banner = page.getByTestId('error-state')
  const button = page.getByTestId('tag-albums-retry')

  await expect(banner.locator('p')).toHaveText('Discogs nicht erreichbar — bitte erneut versuchen.')
  await expect(button).toHaveText('Erneut versuchen')
  await expect(banner).toBeInViewport({ ratio: 1 })
  await expect(button).toBeInViewport({ ratio: 1 })
  expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
}

test.describe('Retry after a failed tag request on a 375px phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('offers the retry on one screen and shows the albums after a tap', async ({ page }) => {
    await openFailedTag(page)
    await expectRetryVisibleWithoutScrolling(page)

    // `overflow-x: auto` computes `overflow-y` to `auto` on the chip row.
    expect(
      (await findVerticalScrollers(page)).filter((testId) => testId !== 'tag-chip-row'),
    ).toEqual(['full-results-list'])
    await expectNoInnerHorizontalOverflow(page, 'failed tag request')

    await page.getByTestId('tag-albums-retry').tap()

    await expect(page.getByTestId('tag-album-title')).toHaveText(
      tagAlbumsResponse.albums.map((album) => album.title),
    )
    await expect(page.getByTestId('error-state')).toHaveCount(0)
  })
})

test.describe('Retry after a failed tag request at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('shows the banner and the button without scrolling', async ({ page }) => {
    await openFailedTag(page)
    await expectRetryVisibleWithoutScrolling(page)
  })
})
