import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enableAutoUnmount, mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import LibraryView from './LibraryView.vue'
import type { VueWrapper } from '@vue/test-utils'
import type { LibraryAlbum } from '@/platform/api/libraryApi'
import { getLibraryAlbums, getLibraryGenres } from '@/platform/api/libraryApi'
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from '@/platform/ui/buttons'
import { setupTestEnv, createTestRouter } from '@/test-utils'

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): {
    readonly isPhone: typeof isPhone
    readonly isTablet: ReturnType<typeof ref<boolean>>
    readonly isDesktop: ReturnType<typeof ref<boolean>>
  } => ({
    isPhone,
    isTablet: ref(false),
    isDesktop: ref(false),
  }),
}))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(),
  getLibraryArtists: vi.fn(),
  getLibraryGenres: vi.fn(),
  getRescanStatus: vi.fn(),
  triggerLibraryRescan: vi.fn(),
}))

vi.mock('@/platform/api/playbackApi', () => ({
  playAlbum: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
}))

vi.mock('@/platform/api/queueApi', () => ({
  addAlbumToQueue: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
}))

vi.mock('@/platform/api/tidalAlbumsApi', () => ({
  getTidalAlbums: vi.fn(),
  getTidalFeaturedAlbums: vi.fn(),
}))

const album: LibraryAlbum = {
  id: '1',
  title: 'Kid A',
  artist: 'Radiohead',
  releaseYear: 2000,
  coverArtUrl: 'http://localhost:9000/music/1/cover.jpg',
}

enableAutoUnmount(afterEach)

const mountView = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [
      { path: '/library', name: 'library', component: LibraryView },
      { path: '/album/:albumId', name: 'album-detail', component: { template: '<div />' } },
    ],
    '/library',
  )
  const wrapper = mount(LibraryView, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const classesOf = (wrapper: VueWrapper, testId: string): readonly string[] =>
  wrapper.get(`[data-testid="${testId}"]`).classes()

const sorted = (classes: readonly string[]): readonly string[] => [...classes].sort()

const tokens = (...classes: readonly string[]): readonly string[] =>
  sorted(classes.flatMap((value) => value.split(' ')))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  setupTestEnv()
  isPhone.value = false
  vi.mocked(getLibraryAlbums).mockResolvedValue({
    ok: true,
    value: { albums: [album], hasMore: true },
  })
  vi.mocked(getLibraryGenres).mockResolvedValue({ ok: true, value: [] })
})

describe('LibraryView — shared button styles', () => {
  it('styles the phone rescan button as an icon button with an inset outline', async () => {
    isPhone.value = true
    const wrapper = await mountView()

    expect(sorted(classesOf(wrapper, 'rescan-library-button'))).toEqual(
      tokens(ICON_BUTTON_CLASS, '-outline-offset-2'),
    )
  })

  it('styles the rescan button as an icon button at the row end above phone width', async () => {
    const wrapper = await mountView()

    expect(sorted(classesOf(wrapper, 'rescan-library-button'))).toEqual(
      tokens(ICON_BUTTON_CLASS, 'ml-auto flex-shrink-0'),
    )
  })

  it('styles load-more-button as a secondary button above phone width', async () => {
    const wrapper = await mountView()

    expect(sorted(classesOf(wrapper, 'load-more-button'))).toEqual(tokens(BUTTON_SECONDARY_CLASS))
  })

  it('styles the clear button beside the filter summary as an icon button', async () => {
    isPhone.value = true
    sessionStorage.setItem('library-decade-filter', '1990s')
    const wrapper = await mountView()

    expect(sorted(classesOf(wrapper, 'filter-summary-clear'))).toEqual(
      tokens(ICON_BUTTON_CLASS, 'flex-shrink-0'),
    )
  })

  it('makes the done button the only accent-filled button while the sheet is open', async () => {
    isPhone.value = true
    const wrapper = await mountView()
    await wrapper.get('[data-testid="filter-summary"]').trigger('click')
    await flushPromises()

    expect(sorted(classesOf(wrapper, 'filter-sheet-done'))).toEqual(
      tokens(BUTTON_PRIMARY_CLASS, 'w-full'),
    )
    const filled = Array.from(document.querySelectorAll('button.bg-accent-fill')).map((button) =>
      button.getAttribute('data-testid'),
    )
    expect(filled).toEqual(['filter-sheet-done'])
  })
})

describe('LibraryView — view toggle and controls row', () => {
  it.each(['grid-view-button', 'list-view-button'])(
    'gives %s one 44px square size at every breakpoint',
    async (testId) => {
      const wrapper = await mountView()

      const sizes = classesOf(wrapper, testId).filter((name) => /(^|:)(min-)?[hw]-/.test(name))
      expect(sizes).toEqual(['h-11', 'w-11'])
    },
  )

  it.each(['source-local', 'source-tidal', 'browse-mode-albums', 'browse-mode-artists'])(
    'gives the %s segment a 44px minimum in both directions',
    async (testId) => {
      const wrapper = await mountView()

      const minimums = classesOf(wrapper, testId).filter((name) => /(^|:)min-[hw]-/.test(name))
      expect(minimums).toEqual(['min-h-11', 'min-w-11'])
    },
  )

  it('fills only the pressed view button and swaps the fill on click', async () => {
    const wrapper = await mountView()

    const viewButtons = (): ReadonlyArray<readonly [string | undefined, boolean, boolean]> =>
      ['grid-view-button', 'list-view-button'].map((testId) => {
        const classes = classesOf(wrapper, testId)
        return [
          wrapper.get(`[data-testid="${testId}"]`).attributes('aria-pressed'),
          classes.includes('bg-selected'),
          classes.includes('text-on-selected'),
        ] as const
      })

    expect(viewButtons()).toEqual([
      ['true', true, true],
      ['false', false, false],
    ])

    await wrapper.get('[data-testid="list-view-button"]').trigger('click')

    expect(viewButtons()).toEqual([
      ['false', false, false],
      ['true', true, true],
    ])
  })

  it('tightens the segment padding and the row gap on phones only', async () => {
    const wrapper = await mountView()

    const spacing = (testId: string): readonly string[] =>
      classesOf(wrapper, testId).filter((name) => /(^|:)(px|gap)-/.test(name))
    expect(spacing('source-local')).toEqual(['px-1.5', 'sm:px-3'])
    expect(spacing('library-controls-row')).toEqual([
      'gap-x-1',
      'gap-y-2',
      'sm:gap-x-3',
      'sm:gap-y-3',
    ])
    expect(spacing('source-selector')).toEqual(['gap-1', 'sm:gap-2'])
  })
})
