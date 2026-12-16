import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import LibraryView from './LibraryView.vue'
import { setupTestEnv, createTestRouter, openLibraryFilters } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import type { LibraryAlbum } from '@/platform/api/libraryApi'

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): {
    readonly isPhone: typeof isPhone
    readonly isTablet: ReturnType<typeof ref<boolean>>
    readonly isDesktop: ReturnType<typeof ref<boolean>>
  } => ({ isPhone, isTablet: ref(false), isDesktop: ref(true) }),
}))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(),
  getLibraryArtists: vi.fn(),
  getLibraryGenres: vi.fn(),
  getRescanStatus: vi.fn(),
  triggerLibraryRescan: vi.fn(),
}))
vi.mock('@/platform/api/playbackApi', () => ({ playAlbum: vi.fn() }))
vi.mock('@/platform/api/queueApi', () => ({ addAlbumToQueue: vi.fn() }))
vi.mock('@/platform/api/tidalAlbumsApi', () => ({
  getTidalAlbums: vi.fn(),
  getTidalFeaturedAlbums: vi.fn(),
}))

import { getLibraryAlbums, getLibraryArtists, getLibraryGenres } from '@/platform/api/libraryApi'
import { getTidalAlbums, getTidalFeaturedAlbums } from '@/platform/api/tidalAlbumsApi'

enableAutoUnmount(afterEach)

const album: LibraryAlbum = {
  id: '1',
  title: 'Kid A',
  artist: 'Radiohead',
  releaseYear: 2000,
  coverArtUrl: 'http://localhost:9000/music/1/cover.jpg',
}

const serverError = {
  ok: false,
  error: { type: 'SERVER_ERROR', status: 503, message: 'LMS not reachable' },
} as const

const mountView = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [
      { path: '/library', name: 'library', component: LibraryView },
      { path: '/playlists', name: 'playlists', component: { template: '<div />' } },
    ],
    '/library',
  )
  const wrapper = mount(LibraryView, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const byId = (testId: string): string => `[data-testid="${testId}"]`
const has = (wrapper: VueWrapper, testId: string): boolean => wrapper.find(byId(testId)).exists()
const summary = (wrapper: VueWrapper): string => wrapper.get(byId('filter-summary-text')).text()
const click = async (wrapper: VueWrapper, testId: string): Promise<void> => {
  await wrapper.get(byId(testId)).trigger('click')
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  setupTestEnv()
  isPhone.value = false
  vi.mocked(getLibraryAlbums).mockResolvedValue({
    ok: true,
    value: { albums: [album], hasMore: false },
  })
  vi.mocked(getLibraryArtists).mockResolvedValue({
    ok: true,
    value: { artists: [{ id: 'a1', name: 'Radiohead' }], hasMore: false },
  })
  vi.mocked(getLibraryGenres).mockResolvedValue({
    ok: true,
    value: [
      { id: 153, name: 'Rock', albumCount: 81 },
      { id: 42, name: 'Jazz', albumCount: 12 },
    ],
  })
  vi.mocked(getTidalAlbums).mockResolvedValue({ ok: true, value: { albums: [], totalCount: 0 } })
  vi.mocked(getTidalFeaturedAlbums).mockResolvedValue({
    ok: true,
    value: { albums: [], totalCount: 0 },
  })
})

describe('LibraryView — the desktop filter row', () => {
  it.each([
    {
      language: 'en',
      text: 'Artist A–Z · All albums',
      name: 'Sort and filter: Artist A–Z · All albums',
      dialog: 'Sort & filter',
      filtered: 'Artist A–Z · 90s',
      clear: 'Clear all filters',
      adjusted: 'Decade filter cleared — "Recently added" covers the whole library',
    },
    {
      language: 'de',
      text: 'Künstler A–Z · Alle Alben',
      name: 'Sortieren und filtern: Künstler A–Z · Alle Alben',
      dialog: 'Sortieren & filtern',
      filtered: 'Künstler A–Z · 90er',
      clear: 'Alle Filter zurücksetzen',
      adjusted: 'Dekaden-Filter entfernt – „Kürzlich hinzugefügt" gilt für die ganze Bibliothek',
    },
  ] as const)('speaks $language throughout', async (expected) => {
    useI18nStore().setLanguage(expected.language)
    const wrapper = await mountView()

    expect(summary(wrapper)).toBe(expected.text)
    expect(wrapper.get(byId('filter-summary')).attributes('aria-label')).toBe(expected.name)

    await openLibraryFilters(wrapper)
    expect(wrapper.get(byId('filter-popover')).attributes('aria-label')).toBe(expected.dialog)

    await click(wrapper, 'decade-chip-1990s')
    expect(summary(wrapper)).toBe(expected.filtered)
    expect(wrapper.get(byId('filter-summary-clear')).attributes('aria-label')).toBe(expected.clear)
    expect(wrapper.get(byId('clear-all-filters')).text()).toBe(`× ${expected.clear}`)

    await click(wrapper, 'sort-chip-recently-added')
    expect(wrapper.get(byId('filter-adjusted-message')).text()).toBe(expected.adjusted)
  })

  it('puts search field, summary, reset and rescan button in one row, in that order', async () => {
    sessionStorage.setItem('library-decade-filter', '1990s')
    const wrapper = await mountView()

    const row = wrapper.get(byId('filter-summary')).element.parentElement
    const ids = Array.from(row?.querySelectorAll('input, button') ?? []).map((control) =>
      control.getAttribute('data-testid'),
    )

    expect(ids).toEqual([
      'library-search-input',
      'filter-summary',
      'filter-summary-clear',
      'rescan-library-button',
    ])
  })

  it('drops summary, reset and popover in artist mode', async () => {
    sessionStorage.setItem('library-decade-filter', '1990s')
    const wrapper = await mountView()
    const field = wrapper.get(byId('library-search-input')).element

    await click(wrapper, 'browse-mode-artists')

    expect(wrapper.get(byId('library-search-input')).element).toBe(field)
    expect(has(wrapper, 'filter-summary')).toBe(false)
    expect(has(wrapper, 'filter-summary-clear')).toBe(false)
    expect(has(wrapper, 'filter-popover')).toBe(false)
  })

  it('is absent on the Tidal tab', async () => {
    const wrapper = await mountView()

    await click(wrapper, 'source-tidal')

    expect(has(wrapper, 'library-search-input')).toBe(false)
    expect(has(wrapper, 'filter-summary')).toBe(false)
    expect(has(wrapper, 'filter-popover')).toBe(false)
  })

  it('keeps the same search field through loading, error and empty states', async () => {
    const wrapper = await mountView()
    const field = wrapper.get(byId('library-search-input')).element
    const isSameField = (): boolean =>
      wrapper.get(byId('library-search-input')).element === field && has(wrapper, 'filter-summary')
    await openLibraryFilters(wrapper)

    vi.mocked(getLibraryAlbums).mockReturnValueOnce(new Promise(() => {}))
    await click(wrapper, 'sort-chip-title-az')
    expect(has(wrapper, 'loading-state')).toBe(true)
    expect(isSameField()).toBe(true)

    vi.mocked(getLibraryAlbums).mockResolvedValueOnce(serverError)
    await click(wrapper, 'sort-chip-year-newest')
    expect(has(wrapper, 'error-state')).toBe(true)
    expect(isSameField()).toBe(true)

    vi.mocked(getLibraryAlbums).mockResolvedValueOnce({
      ok: true,
      value: { albums: [], hasMore: false },
    })
    await click(wrapper, 'sort-chip-artist-az')
    expect(has(wrapper, 'empty-state')).toBe(true)
    expect(isSameField()).toBe(true)
  })
})

describe('LibraryView — the filter popover', () => {
  it('opens as a labelled dialog and takes the focus', async () => {
    const wrapper = await mountView()
    const trigger = wrapper.get(byId('filter-summary'))
    expect(trigger.attributes('aria-haspopup')).toBe('dialog')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(has(wrapper, 'filter-popover')).toBe(false)

    await openLibraryFilters(wrapper)

    const popover = wrapper.get(byId('filter-popover'))
    expect(popover.attributes('role')).toBe('dialog')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(popover.element)
    expect(has(wrapper, 'filter-sheet')).toBe(false)
  })

  it.each(['Escape', 'a click outside'])('closes on %s and returns the focus', async (way) => {
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)

    await (way === 'Escape'
      ? wrapper.get(byId('filter-popover')).trigger('keydown', { key: 'Escape' })
      : wrapper.get('button[aria-hidden="true"]').trigger('click'))
    await flushPromises()

    const trigger = wrapper.get(byId('filter-summary'))
    expect(has(wrapper, 'filter-popover')).toBe(false)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
  })

  it.each([
    { control: 'sort-chip-title-az', query: { sort: 'title-az' }, text: 'Album A–Z · All albums' },
    { control: 'decade-chip-1990s', query: { decade: '1990s' }, text: 'Artist A–Z · 90s' },
    { control: 'genre-chip-42', query: { genreId: 42 }, text: 'Artist A–Z · Jazz' },
  ])('applies $control at once and stays open', async ({ control, query, text }) => {
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)

    await click(wrapper, control)

    expect(getLibraryAlbums).toHaveBeenLastCalledWith(60, 0, expect.objectContaining(query))
    expect(summary(wrapper)).toBe(text)
    expect(has(wrapper, 'filter-popover')).toBe(true)
  })

  it('applies a typed genre at once and stays open', async () => {
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)

    await wrapper.get(byId('genre-filter-input')).setValue('Jazz')
    await flushPromises()

    expect(getLibraryAlbums).toHaveBeenLastCalledWith(
      60,
      0,
      expect.objectContaining({ genreId: 42 }),
    )
    expect(has(wrapper, 'filter-popover')).toBe(true)
  })

  it.each(['filter-summary-clear', 'clear-all-filters'])('resets through %s', async (testId) => {
    sessionStorage.setItem('library-decade-filter', '1990s')
    sessionStorage.setItem('library-genre-filter', '153')
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)

    await click(wrapper, testId)

    expect(getLibraryAlbums).toHaveBeenLastCalledWith(60, 0, {
      sort: 'artist-az',
      decade: 'all',
      genreId: undefined,
      search: undefined,
    })
    expect(summary(wrapper)).toBe('Artist A–Z · All albums')
    expect(has(wrapper, 'filter-summary-clear')).toBe(false)
    expect(has(wrapper, 'clear-all-filters')).toBe(false)
    expect(has(wrapper, 'filter-popover')).toBe(true)
  })

  it('shows the adjusted message once, outside, and keeps it after closing', async () => {
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)
    await click(wrapper, 'decade-chip-1990s')
    await click(wrapper, 'sort-chip-recently-added')

    expect(wrapper.findAll(byId('filter-adjusted-message'))).toHaveLength(1)
    expect(wrapper.get(byId('filter-popover')).find(byId('filter-adjusted-message')).exists()).toBe(
      false,
    )

    await wrapper.get(byId('filter-popover')).trigger('keydown', { key: 'Escape' })

    expect(has(wrapper, 'filter-popover')).toBe(false)
    expect(wrapper.findAll(byId('filter-adjusted-message'))).toHaveLength(1)
  })

  it.each([
    {
      name: 'the window narrows to a phone',
      leave: async (): Promise<void> => {
        isPhone.value = true
        await nextTick()
      },
      back: async (): Promise<void> => {
        isPhone.value = false
        await nextTick()
      },
    },
    {
      name: 'the artist list takes over',
      leave: (wrapper: VueWrapper): Promise<void> => click(wrapper, 'browse-mode-artists'),
      back: (wrapper: VueWrapper): Promise<void> => click(wrapper, 'browse-mode-albums'),
    },
    {
      name: 'the source changes to Tidal',
      leave: (wrapper: VueWrapper): Promise<void> => click(wrapper, 'source-tidal'),
      back: (wrapper: VueWrapper): Promise<void> => click(wrapper, 'source-local'),
    },
  ])('closes when $name and stays closed on the way back', async ({ leave, back }) => {
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)

    await leave(wrapper)
    expect(has(wrapper, 'filter-popover')).toBe(false)
    expect(has(wrapper, 'filter-sheet')).toBe(false)

    await back(wrapper)
    expect(has(wrapper, 'filter-popover')).toBe(false)
    expect(wrapper.get(byId('filter-summary')).attributes('aria-expanded')).toBe('false')
  })

  it.each([
    { name: 'narrows to a phone', fromPhone: false, panel: 'filter-popover' },
    { name: 'widens to a desktop', fromPhone: true, panel: 'filter-sheet' },
  ])('returns the focus to the button when the window $name', async ({ fromPhone, panel }) => {
    isPhone.value = fromPhone
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)
    expect(has(wrapper, panel)).toBe(true)

    isPhone.value = !fromPhone
    await flushPromises()

    expect(has(wrapper, 'filter-popover')).toBe(false)
    expect(has(wrapper, 'filter-sheet')).toBe(false)
    expect(document.activeElement).toBe(wrapper.get(byId('filter-summary')).element)
  })

  it.each([false, true])(
    'leaves the focus alone when the width changes with nothing open (phone first: %s)',
    async (fromPhone) => {
      isPhone.value = fromPhone
      const wrapper = await mountView()
      const field = wrapper.get<HTMLElement>(byId('library-search-input')).element
      field.focus()

      isPhone.value = !fromPhone
      await flushPromises()

      expect(document.activeElement).toBe(field)
    },
  )

  it('gives a phone the sheet, with the adjusted message inside it', async () => {
    isPhone.value = true
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)
    await click(wrapper, 'decade-chip-1990s')
    await click(wrapper, 'sort-chip-recently-added')

    expect(has(wrapper, 'filter-popover')).toBe(false)
    expect(wrapper.findAll(byId('filter-adjusted-message'))).toHaveLength(1)
    expect(wrapper.get(byId('filter-sheet')).find(byId('filter-adjusted-message')).exists()).toBe(
      true,
    )
  })
})

describe('LibraryView — the height of the filter popover', () => {
  const heightWith = async (innerHeight: number, rowBottom: number): Promise<string> => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(innerHeight)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 400, rowBottom),
    )
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)
    return wrapper.get<HTMLElement>(byId('filter-popover')).element.style.maxHeight
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('ends above the bottom of the window', async () => {
    expect(await heightWith(800, 303)).toBe('481px')
  })

  it('does not shrink below a usable height in a low window', async () => {
    expect(await heightWith(400, 303)).toBe('240px')
  })

  it('follows the window while it is open', async () => {
    const innerHeight = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(900)
    const wrapper = await mountView()
    await openLibraryFilters(wrapper)

    innerHeight.mockReturnValue(700)
    window.dispatchEvent(new Event('resize'))
    await nextTick()

    expect(wrapper.get<HTMLElement>(byId('filter-popover')).element.style.maxHeight).toBe('684px')
  })
})
