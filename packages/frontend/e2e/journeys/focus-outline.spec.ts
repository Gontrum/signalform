import { test, expect, type Page } from '@playwright/test'
import {
  BOTTOM_CHROME_TEST_IDS,
  appScreens,
  mockAppScreen,
  type AppScreen,
} from '../helpers/appScreens.ts'
import { readFocus, walkFocusByTab, type FocusedElement } from '../helpers/focusWalk.ts'
import { pagedLibraryAlbumsResponse, twoUsersResponse } from '../helpers/fixtures.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'

const ACCENT_600 = 'rgb(37, 99, 235)'
const WHITE = 'rgb(255, 255, 255)'
const SEARCH_INPUT_RING = 'rgb(59, 130, 246) 0px 0px 0px 2px inset'
const HERO_BUTTON_TEST_IDS = ['artist-radio-button', 'genre-tag-radio-button'] as const
// Accent fill: an accent outline inside it would be invisible.
const WHITE_WITHOUT_PHOTO_TEST_IDS = ['artist-radio-button'] as const
const HERO_IMAGE_URL =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/%3E'

const VIEWPORTS = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'desktop', width: 1280, height: 800 },
] as const

type ViewportName = (typeof VIEWPORTS)[number]['name']

interface KeyTestIds {
  readonly both: readonly string[]
  readonly phone?: readonly string[]
  readonly desktop?: readonly string[]
}

const VOLUME_SLIDER = 'now-playing-panel > range'
const PROGRESS_THUMB = 'now-playing-panel > slider'
const NAV_LINKS = ['nav-search', 'nav-library', 'nav-queue', 'nav-settings'] as const

const keyTestIds: Readonly<Record<string, KeyTestIds>> = {
  '/': {
    both: ['search-input', 'recently-added-album', 'personal-radio-button', 'loved-radio-button'],
  },
  'search results': {
    both: [
      'back-button',
      'search-input',
      'genre-radio-from-search-button',
      'artist-result-item > button',
      'tag-result-item > button',
      'track-row-play',
      'track-row-add-to-queue',
      'album-result-item-album-local-1',
      'play-album-button-album-local-1',
      'add-album-to-queue-button-album-local-1',
    ],
    desktop: ['go-to-artist-button-album-local-1'],
  },
  '/library grid': {
    both: [
      'library-playlists-link',
      'rescan-library-button',
      'source-local',
      'browse-mode-artists',
      'list-view-button',
      'library-search-input',
      'filter-summary',
      'album-navigate-button',
      'play-album-button',
      'add-album-to-queue-button',
      'load-more-button',
    ],
  },
  '/library list': {
    both: [
      'grid-view-button',
      'album-list-row',
      'list-row-play-button',
      'list-row-add-to-queue-button',
      'load-more-button',
    ],
  },
  '/library format tag': {
    both: [
      'source-local',
      'browse-mode-artists',
      'library-search-input',
      'filter-summary',
      'filter-summary-clear',
      'tag-album-card',
      'tag-albums-load-more',
    ],
  },
  '/album/42': {
    both: [
      'page-header-back',
      'artist-link-button',
      'play-album-button',
      'add-album-to-queue-button',
      'track-row-play',
      'track-row-add-to-queue',
    ],
  },
  '/artist/unified': {
    both: [
      'page-header-back',
      'artist-radio-button',
      'genre-tag-radio-button',
      'top-tracks-add-all-button',
      'track-row-play',
      'track-row-add-to-queue',
      'artist-sort-year',
      'local-album-item',
      'tidal-album-item',
      'similar-artist-card',
    ],
  },
  '/queue': {
    both: [
      'radio-mode-toggle',
      'queue-menu',
      'queue-track-jump',
      'queue-track-reorder',
      'queue-track-remove',
    ],
  },
  '/playlists': {
    both: [
      'page-header-back',
      'playlist-name-input',
      'playlist-save-button',
      'playlist-tracks-toggle',
      'playlist-rename-button',
      'playlist-load-button',
      'playlist-delete-button',
      'tidal-playlist-tracks-toggle',
      'tidal-playlist-play',
      'playlist-import-toggle',
    ],
  },
  '/settings': {
    both: [
      'lms-host-input',
      'discover-button',
      'list-players-button',
      'language-select',
      'personal-radio-toggle',
      'discovery-slider',
      'scrobbling-toggle',
      'save-button',
      'run-setup-button',
      'user-name-input',
      'user-save-button',
      'user-delete-button',
      'new-user-input',
      'add-user-button',
    ],
  },
  '/now-playing': {
    both: [
      'page-header-back',
      'track-artist',
      'track-album',
      'love-button',
      'sleep-timer-button',
      'shuffle-button',
      'play-pause-button',
      'repeat-button',
      VOLUME_SLIDER,
      PROGRESS_THUMB,
      'view-full-queue',
    ],
  },
}

const shortLibraryResponse = {
  ...pagedLibraryAlbumsResponse,
  albums: pagedLibraryAlbumsResponse.albums.slice(0, 6),
}

const focusScreens: readonly AppScreen[] = appScreens.map((screen) =>
  screen.path === '/library'
    ? { ...screen, mocks: { ...screen.mocks, libraryAlbums: shortLibraryResponse } }
    : screen,
)

const PHONE_ONLY_TEST_IDS: readonly string[] = BOTTOM_CHROME_TEST_IDS

const expectedKeys = (screen: AppScreen, viewport: ViewportName): readonly string[] => {
  const keys = keyTestIds[screen.name]
  if (keys === undefined) {
    throw new Error(`No key testids for ${screen.name}`)
  }
  const isImmersive = screen.name === '/now-playing'
  const phoneChrome = isImmersive ? [] : BOTTOM_CHROME_TEST_IDS
  const desktopChrome = isImmersive ? [] : [...NAV_LINKS, VOLUME_SLIDER, PROGRESS_THUMB]
  return viewport === 'phone'
    ? [...keys.both, ...(keys.phone ?? []), ...phoneChrome]
    : [...keys.both, ...(keys.desktop ?? []), ...desktopChrome]
}

const openFocusScreen = async (
  page: Page,
  screen: AppScreen,
  viewport: ViewportName,
): Promise<void> => {
  await mockAppScreen(page, screen)
  // Auto-loading would disable load-more just when Tab should reach it.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'IntersectionObserver')
  })
  await page.goto(screen.path)
  await screen.open?.(page)

  const testIds =
    viewport === 'phone'
      ? screen.expectedTestIds
      : screen.expectedTestIds.filter((testid) => !PHONE_ONLY_TEST_IDS.includes(testid))
  for (const testid of testIds) {
    await expect(page.getByTestId(testid).first()).toBeVisible()
  }
  if (screen.name === '/playlists') {
    await page.getByTestId('playlist-name-input').fill('Focus walk')
  }
}

const styleProblems = (
  focused: FocusedElement,
  whiteLabels: readonly string[],
): readonly string[] => {
  if (focused.label === 'search-input') {
    return [
      ...(focused.outlineStyle === 'none' ? [] : [`outline-style ${focused.outlineStyle}`]),
      ...(focused.boxShadow.includes(SEARCH_INPUT_RING) ? [] : [`ring ${focused.boxShadow}`]),
    ]
  }
  const color = whiteLabels.includes(focused.label) ? WHITE : ACCENT_600
  return [
    ...(focused.outlineStyle === 'solid' ? [] : [`outline-style ${focused.outlineStyle}`]),
    ...(focused.outlineWidth === '2px' ? [] : [`outline-width ${focused.outlineWidth}`]),
    ...(focused.outlineColor === color ? [] : [`outline-color ${focused.outlineColor}`]),
    ...(focused.boxShadow.includes('0px 0px 0px 2px') ? [`ring ${focused.boxShadow}`] : []),
  ]
}

const describeProblems = (
  walk: readonly FocusedElement[],
  whiteLabels: readonly string[] = [],
): readonly string[] => [
  ...new Set(
    walk.flatMap((focused) =>
      [
        ...styleProblems(focused, whiteLabels),
        ...(focused.label === 'search-input' ? [] : [...focused.clippedBy, ...focused.coveredBy]),
      ].map((problem) => `${focused.label}: ${problem}`),
    ),
  ),
]

const labelsOf = (walk: readonly FocusedElement[]): readonly string[] =>
  walk.map(({ label }) => label)

interface WalkChecks {
  readonly title: string
  readonly beforeWalk?: (page: Page) => Promise<void>
  readonly afterWalk: (page: Page, walk: readonly FocusedElement[]) => Promise<void>
}

const walkChecks: Readonly<Record<string, WalkChecks | undefined>> = {
  'search results': {
    title: 'through every track row and on to the albums',
    afterWalk: async (_page, walk) => {
      const labels = labelsOf(walk)
      const firstRow = labels.indexOf('track-row-play')

      expect
        .soft(labels.slice(firstRow, firstRow + 5), 'Tab order from the first track row')
        .toEqual([
          'track-row-play',
          'track-row-add-to-queue',
          'track-row-play',
          'track-row-add-to-queue',
          'album-result-item-album-local-1',
        ])
      expect
        .soft(
          labels.filter((label) => label === 'track-row-play'),
          'one play button per track row',
        )
        .toHaveLength(2)
    },
  },
  '/library grid': {
    title: 'the album card overlay buttons inside',
    afterWalk: async (_page, walk) => {
      const overlayButtons = walk.filter(({ label }) =>
        ['play-album-button', 'add-album-to-queue-button'].includes(label),
      )

      expect.soft(overlayButtons, 'overlay buttons of six album cards').toHaveLength(12)
      expect
        .soft(
          overlayButtons.every(({ isOutlineInside }) => isOutlineInside),
          'every overlay button is outlined inside',
        )
        .toBe(true)
    },
  },
  '/album/42': {
    title: 'through every track row in order',
    afterWalk: async (_page, walk) => {
      expect
        .soft(
          labelsOf(walk).filter((label) => label.startsWith('track-row')),
          'Tab order of the album track rows',
        )
        .toEqual([
          'track-row-play',
          'track-row-add-to-queue',
          'track-row-play',
          'track-row-add-to-queue',
        ])
    },
  },
  '/artist/unified': {
    title:
      'through the top tracks without one that has no url, and without a photo only the filled radio button is white, and inside',
    beforeWalk: async (page) => {
      await expect(page.getByTestId('track-row')).toHaveCount(2)
    },
    afterWalk: async (page, walk) => {
      const labels = labelsOf(walk)
      const addAll = labels.indexOf('top-tracks-add-all-button')

      expect
        .soft(labels.slice(addAll, addAll + 4), 'Tab order through the top tracks')
        .toEqual([
          'top-tracks-add-all-button',
          'track-row-play',
          'track-row-add-to-queue',
          'artist-sort-year',
        ])

      const heroButtons = walk
        .filter(({ label }) => HERO_BUTTON_TEST_IDS.some((testid) => testid === label))
        .map(({ label, outlineColor, isOutlineInside }) => ({
          label,
          outlineColor,
          isOutlineInside,
        }))
      const genreTag = {
        label: 'genre-tag-radio-button',
        outlineColor: ACCENT_600,
        isOutlineInside: true,
      }
      expect
        .soft(heroButtons, 'hero button outlines without a photo')
        .toEqual([
          { label: 'artist-radio-button', outlineColor: WHITE, isOutlineInside: true },
          genreTag,
          genreTag,
          genreTag,
        ])
      await page.getByTestId('artist-radio-button').focus()
      await expect(page.getByTestId('artist-radio-button')).toHaveCSS('outline-offset', '-4px')
    },
  },
}

const screenNamed = (name: string): AppScreen => {
  const screen = focusScreens.find((candidate) => candidate.name === name)
  if (screen === undefined) {
    throw new Error(`Unknown screen ${name}`)
  }
  return screen
}

const outlineStyleOf = async (page: Page, testid: string): Promise<string> =>
  await page.getByTestId(testid).evaluate((element) => getComputedStyle(element).outlineStyle)

// A renamed screen would otherwise drop its extra checks without a failure.
Object.keys(walkChecks).forEach((name) => screenNamed(name))

for (const viewport of VIEWPORTS) {
  test.describe(`Keyboard focus outline (${viewport.name} ${viewport.width}px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    for (const screen of focusScreens) {
      const extra = walkChecks[screen.name]
      const alsoChecked = extra === undefined ? '' : `, ${extra.title}`

      test(`every Tab stop on ${screen.name} shows the whole outline${alsoChecked}`, async ({
        page,
      }) => {
        await openFocusScreen(page, screen, viewport.name)
        await extra?.beforeWalk?.(page)

        const walk = await walkFocusByTab(page)

        expect
          .soft(describeProblems(walk, WHITE_WITHOUT_PHOTO_TEST_IDS), 'outline problems')
          .toEqual([])
        expect
          .soft(labelsOf(walk), 'Tab reaches every key control')
          .toEqual(expect.arrayContaining([...expectedKeys(screen, viewport.name)]))
        await extra?.afterWalk(page, walk)
      })
    }

    test('the artist hero buttons show a white outline on a photo', async ({ page }) => {
      const screen = screenNamed('/artist/unified')
      await openFocusScreen(
        page,
        { ...screen, mocks: { ...screen.mocks, artistImages: { imageUrl: HERO_IMAGE_URL } } },
        viewport.name,
      )
      await expect(page.getByTestId('artist-name')).toHaveCSS('color', WHITE)

      const walk = await walkFocusByTab(page)

      expect(describeProblems(walk, HERO_BUTTON_TEST_IDS)).toEqual([])
      expect(labelsOf(walk)).toEqual(expect.arrayContaining([...HERO_BUTTON_TEST_IDS]))
    })

    test('a mouse click leaves no outline', async ({ page }) => {
      await openFocusScreen(page, screenNamed('/library grid'), viewport.name)

      for (const testid of ['browse-mode-albums', 'grid-view-button']) {
        await page.getByTestId(testid).click()
        await expect(page.getByTestId(testid)).toBeFocused()
        expect(await outlineStyleOf(page, testid), testid).toBe('none')
      }
    })

    for (const menu of [
      {
        screenName: '/now-playing',
        trigger: 'sleep-timer-button',
        panel: 'sleep-timer-menu',
        items: ['sleep-timer-preset-15', 'sleep-timer-preset-30'],
      },
      {
        screenName: '/queue',
        trigger: 'queue-menu',
        panel: 'queue-menu-panel',
        items: ['playlists-toggle', 'queue-select-mode-toggle', 'queue-clear-button'],
      },
    ] as const) {
      test(`${menu.panel} outlines its items, never the panel`, async ({ page }) => {
        await openFocusScreen(page, screenNamed(menu.screenName), viewport.name)
        await page.getByTestId(menu.trigger).focus()
        await page.keyboard.press('Enter')
        await expect(page.getByTestId(menu.items[0])).toBeFocused()
        const itemCount = await page.getByTestId(menu.panel).getByRole('menuitem').count()

        const items: FocusedElement[] = []
        for (let index = 0; index < itemCount; index += 1) {
          if (index > 0) {
            await page.keyboard.press('ArrowDown')
          }
          expect(await outlineStyleOf(page, menu.panel)).toBe('none')
          items.push(await readFocus(page))
        }

        expect(describeProblems(items)).toEqual([])
        expect(items.some(({ isRepeat }) => isRepeat)).toBe(false)
        expect(labelsOf(items)).toEqual(expect.arrayContaining([...menu.items]))
      })
    }

    test('the queue select mode controls show the whole outline', async ({ page }) => {
      await openFocusScreen(page, screenNamed('/queue'), viewport.name)
      await page.getByTestId('queue-menu').click()
      await page.getByTestId('queue-select-mode-toggle').click()
      await page.getByTestId('queue-select-all').getByRole('checkbox').check()

      const walk = await walkFocusByTab(page)

      expect(describeProblems(walk)).toEqual([])
      expect(labelsOf(walk)).toEqual(
        expect.arrayContaining([
          'queue-select-all > checkbox',
          'queue-track > checkbox',
          'queue-select-action-bar > button',
          'queue-remove-selected-button',
        ]),
      )
    })

    test('the playlist import form outlines its fields and source labels', async ({ page }) => {
      await openFocusScreen(page, screenNamed('/playlists'), viewport.name)
      await page.getByTestId('playlist-import-toggle').click()
      await page.getByTestId('playlist-import-text').fill('Nova Vale - Afterglow')
      await page.getByTestId('playlist-import-save-toggle').check()
      await page.getByTestId('playlist-import-save-name').fill('Imported')

      const walk = await walkFocusByTab(page)

      expect(describeProblems(walk)).toEqual([])
      expect(labelsOf(walk)).toEqual(
        expect.arrayContaining([
          'playlist-import-source-paste',
          'playlist-import-text',
          'playlist-import-save-toggle',
          'playlist-import-save-name',
          'playlist-import-submit',
        ]),
      )
    })

    test('the user select dialog options show the whole outline', async ({ page }) => {
      await setupApiMocks(page, { users: twoUsersResponse })
      await page.goto('/')
      await expect(page.getByTestId('user-select-dialog')).toBeVisible()

      const walk = await walkFocusByTab(page)

      expect(describeProblems(walk)).toEqual([])
      expect(labelsOf(walk)).toEqual(['user-select-option', 'user-select-option'])
    })

    test('the setup wizard shows the whole outline', async ({ page }) => {
      await setupApiMocks(page)
      await page.goto('/setup')
      await page.getByTestId('manual-host-input').fill('127.0.0.1')

      const walk = await walkFocusByTab(page)

      expect(describeProblems(walk)).toEqual([])
      expect(labelsOf(walk)).toEqual(
        expect.arrayContaining([
          'scan-button',
          'manual-host-input',
          'manual-port-input',
          'proceed-to-player-button',
        ]),
      )
    })
  })
}

test.describe('Keyboard focus outline in the library filter sheet', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('outlines the controls, never the sheet panel', async ({ page }) => {
    await openFocusScreen(page, screenNamed('/library grid'), 'phone')
    await page.getByTestId('filter-summary').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('bottom-sheet')).toBeFocused()
    expect(await outlineStyleOf(page, 'bottom-sheet')).toBe('none')

    const walk = await walkFocusByTab(page)

    expect(describeProblems(walk)).toEqual([])
    expect(labelsOf(walk)).toEqual(
      expect.arrayContaining([
        'bottom-sheet-close',
        'sort-chip-artist-az',
        'decade-chip-all',
        'genre-filter-input',
        'tag-chip-sacd',
        'filter-sheet-done',
      ]),
    )
    expect(labelsOf(walk)).not.toContain('bottom-sheet')
    expect(await outlineStyleOf(page, 'bottom-sheet')).toBe('none')
  })
})

for (const { width, height } of [
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
]) {
  test.describe(`Keyboard focus outline in the library filter popover (${width}px)`, () => {
    test.use({ viewport: { width, height } })

    test('outlines the controls, never the popover panel', async ({ page }) => {
      await page.addInitScript(() => {
        sessionStorage.setItem('library-decade-filter', '2010s')
      })
      await openFocusScreen(page, screenNamed('/library grid'), 'desktop')
      await page.getByTestId('filter-summary').focus()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('filter-popover')).toBeFocused()
      expect(await outlineStyleOf(page, 'filter-popover')).toBe('none')

      const walk = await walkFocusByTab(page)

      expect(describeProblems(walk)).toEqual([])
      expect(labelsOf(walk)).toEqual(
        expect.arrayContaining([
          'sort-chip-artist-az',
          'decade-chip-all',
          'genre-chip-101',
          'genre-filter-input',
          'tag-chip-sacd',
          'clear-all-filters',
        ]),
      )
      expect(labelsOf(walk)).not.toContain('filter-popover')
      expect(labelsOf(walk)).not.toContain('filter-summary')
    })
  })
}
