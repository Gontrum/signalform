/**
 * Journey 1: Search → Play Local Track
 *
 * Asserts that the full search → play flow works end-to-end for a local track.
 * Verifies POST /api/queue/insert-and-play is called with a non-tidal:// URL.
 */
import { test, expect, type Page } from '@playwright/test'
import { setupApiMocks, captureRequest } from '../helpers/mockApi.ts'
import { localTrackSearchResponse, localTrack } from '../helpers/fixtures.ts'

test('Journey 1: search for a local track and tap its row → POST /api/queue/insert-and-play with local URL', async ({
  page,
}) => {
  await setupApiMocks(page, { search: localTrackSearchResponse })

  await page.goto('/')

  const searchInput = page.getByTestId('search-input')
  await searchInput.fill('test')

  const playRequestPromise = captureRequest(page, '/api/queue/insert-and-play')
  await searchInput.press('Enter')

  await expect(page.getByTestId('full-results-list')).toBeVisible({
    timeout: 5000,
  })
  await expect(page.getByTestId(`result-item-${localTrack.id}`)).toBeVisible()

  await page.getByTestId(`result-item-${localTrack.id}`).getByTestId('track-row-play').click()

  const request = await playRequestPromise
  expect(localTrack.url).not.toContain('tidal://')
  expect(request.postDataJSON()).toEqual({ trackUrls: [localTrack.url] })
})

interface RecordedPost {
  readonly path: string
  readonly body: unknown
}

const openResults = async (
  page: Page,
  status?: 'playing' | 'paused',
): Promise<readonly RecordedPost[]> => {
  await setupApiMocks(page, {
    search: localTrackSearchResponse,
    ...(status === undefined
      ? {}
      : {
          playbackStatus: {
            status,
            currentTime: 12,
            currentTrack: { ...localTrack, id: '4711' },
            queuePreview: [],
          },
        }),
  })
  await page.goto('/?q=test&full=true')
  await expect(page.getByTestId('track-row-play')).toBeVisible()
  if (status !== undefined) {
    await expect(page.getByTestId('track-row-play')).toHaveAttribute('aria-current', 'true')
  }

  const posts: RecordedPost[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (request.method() === 'POST' && path.startsWith('/api/')) {
      posts.push({ path, body: request.postDataJSON() })
    }
  })
  return posts
}

// Long enough for a duplicate request of the same key press or tap to show up.
const settle = async (page: Page): Promise<void> => {
  await page.waitForTimeout(300)
}

const INSERT_LOCAL_TRACK: RecordedPost = {
  path: '/api/queue/insert-and-play',
  body: { trackUrls: [localTrack.url] },
}

for (const key of ['Enter', 'Space'] as const) {
  test(`${key} on a focused row sends exactly one play request`, async ({ page }) => {
    const posts = await openResults(page)
    const row = page.getByTestId('track-row-play')
    await row.focus()

    await page.keyboard.press(key)
    await expect(row).toHaveAttribute('aria-current', 'true')
    await settle(page)

    expect(posts).toEqual([INSERT_LOCAL_TRACK])
  })
}

test('"Add to end of queue" on a row sends only the queue request', async ({ page }) => {
  const posts = await openResults(page)

  await page.getByTestId('track-row-menu').click()
  await page.getByTestId('queue-menu-add-to-end').click()
  await expect(page.getByTestId('queue-menu-success')).toBeVisible()
  await settle(page)

  expect(posts).toEqual([{ path: '/api/queue/add', body: { trackUrl: localTrack.url } }])
})

for (const { status, path } of [
  { status: 'playing', path: '/api/playback/pause' },
  { status: 'paused', path: '/api/playback/resume' },
] as const) {
  test(`a tap on the ${status} track only calls ${path}`, async ({ page }) => {
    const posts = await openResults(page, status)

    await page.getByTestId('track-row-play').click()
    await settle(page)

    expect(posts.map((post) => post.path)).toEqual([path])
  })
}

test('a second tap while the play request is pending sends nothing', async ({ page }) => {
  const posts = await openResults(page)
  await page.route('**/api/queue/insert-and-play', () => {})
  const row = page.getByTestId('track-row-play')

  await row.click()
  await row.click()
  await settle(page)

  expect(posts).toEqual([INSERT_LOCAL_TRACK])
})

for (const { outcome, status, current } of [
  { outcome: 'success', status: 204, current: 'true' },
  { outcome: 'failure', status: 503, current: undefined },
] as const) {
  test(`only the tapped row is pending until ${outcome}`, async ({ page }) => {
    const otherTrack = { ...localTrack, id: 'other', title: 'Other', url: 'file:///music/o.flac' }
    await setupApiMocks(page, {
      search: {
        ...localTrackSearchResponse,
        tracks: [{ ...localTrack, duration: 240 }, otherTrack],
      },
    })
    let release = (): void => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/queue/insert-and-play', async (route) => {
      await held
      await route.fulfill(
        status === 204
          ? { status }
          : { status, json: { code: 'LMS_UNREACHABLE', message: 'unreachable' } },
      )
    })
    await page.goto('/?q=test&full=true')
    const tapped = page.getByTestId(`result-item-${localTrack.id}`)
    const row = tapped.getByTestId('track-row-play')
    const title = tapped.getByTestId('track-row-title')
    await expect(row).toBeVisible()
    const before = await title.boundingBox()

    await row.click()

    await expect(row).toHaveAttribute('aria-busy', 'true')
    await expect(tapped.getByTestId('track-row-pending')).toBeVisible()
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(1)
    expect(await title.boundingBox()).toEqual(before)

    release()

    await expect(page.getByTestId('track-row-pending')).toHaveCount(0)
    await expect(row).not.toHaveAttribute('aria-busy')
    if (current === undefined) {
      await expect(row).not.toHaveAttribute('aria-current')
    } else {
      await expect(row).toHaveAttribute('aria-current', current)
    }
  })
}

for (const { language, names } of [
  {
    language: 'en',
    names: [
      'Play Local Test Track Local Artist · Local Album Source: Local Also available on: Tidal 4:00',
      'Pause Other Local Artist · Local Album Source: Local',
    ],
  },
  {
    language: 'de',
    names: [
      'Abspielen Local Test Track Local Artist · Local Album Quelle: Lokal Auch verfügbar auf: Tidal 4:00',
      'Pause Other Local Artist · Local Album Quelle: Lokal',
    ],
  },
] as const) {
  test(`a row is named by its action and its visible text in ${language}`, async ({ page }) => {
    const other = { ...localTrack, id: 'other', title: 'Other', url: 'file:///music/o.flac' }
    await setupApiMocks(page, {
      config: { language },
      search: {
        ...localTrackSearchResponse,
        tracks: [
          {
            ...localTrack,
            duration: 240,
            availableSources: [
              { source: 'local', url: localTrack.url },
              { source: 'tidal', url: 'tidal://1.flc' },
            ],
          },
          other,
        ],
      },
      playbackStatus: { status: 'playing', currentTime: 1, currentTrack: other, queuePreview: [] },
    })
    await page.goto('/?q=test&full=true')
    const rows = page.getByTestId('track-row-play')
    await expect(rows.last()).toHaveAttribute('aria-current', 'true')

    await expect(rows.first()).toHaveAccessibleName(names[0])
    await expect(rows.last()).toHaveAccessibleName(names[1])
  })
}
