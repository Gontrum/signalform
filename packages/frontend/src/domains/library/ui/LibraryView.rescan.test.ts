import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enableAutoUnmount, mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import LibraryView from './LibraryView.vue'
import type { VueWrapper } from '@vue/test-utils'
import type { LibraryAlbum } from '@/platform/api/libraryApi'
import { useI18nStore } from '@/app/i18nStore'
import { setupTestEnv, createTestRouter, openLibraryFilters } from '@/test-utils'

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

import {
  getLibraryAlbums,
  getLibraryArtists,
  getLibraryGenres,
  getRescanStatus,
  triggerLibraryRescan,
} from '@/platform/api/libraryApi'
import { getTidalAlbums, getTidalFeaturedAlbums } from '@/platform/api/tidalAlbumsApi'

const scanning = { scanning: true, step: 'discovery', info: '', totalTime: '' }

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

  const wrapper = mount(LibraryView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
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
    value: { artists: [], hasMore: false },
  })
  vi.mocked(getLibraryGenres).mockResolvedValue({ ok: true, value: [] })
  vi.mocked(getTidalAlbums).mockResolvedValue({ ok: true, value: { albums: [], totalCount: 0 } })
  vi.mocked(getTidalFeaturedAlbums).mockResolvedValue({
    ok: true,
    value: { albums: [], totalCount: 0 },
  })
  vi.mocked(triggerLibraryRescan).mockResolvedValue({ ok: true, value: undefined })
  vi.mocked(getRescanStatus).mockResolvedValue({ ok: true, value: scanning })
})

const BUTTON = '[data-testid="rescan-library-button"]'
const MESSAGE = '[data-testid="rescan-message"]'
const FILTER_ROW = '[data-testid="library-filter-row"]'

const rowTestIds = (wrapper: VueWrapper): readonly (string | null)[] =>
  Array.from(wrapper.get(FILTER_ROW).element.children).map(
    (child) =>
      child.getAttribute('data-testid') ??
      child.querySelector('[data-testid]')?.getAttribute('data-testid') ??
      null,
  )

const clickRescan = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get(BUTTON).trigger('click')
  await flushPromises()
}

describe('LibraryView — the rescan button above phone width', () => {
  it('closes the filter row, with and without active filters', async () => {
    const plain = await mountView()
    expect(rowTestIds(plain)).toEqual([
      'library-search-input',
      'filter-summary',
      'rescan-library-button',
    ])
    plain.unmount()

    sessionStorage.setItem('library-decade-filter', '1990s')
    const filtered = await mountView()
    expect(rowTestIds(filtered)).toEqual([
      'library-search-input',
      'filter-summary',
      'filter-summary-clear',
      'rescan-library-button',
    ])
    expect(filtered.findAll(BUTTON)).toHaveLength(1)
  })

  it('stays in the row in artist mode and still starts a scan there', async () => {
    const wrapper = await mountView()
    await wrapper.get('[data-testid="browse-mode-artists"]').trigger('click')
    await flushPromises()

    expect(rowTestIds(wrapper)).toEqual(['library-search-input', 'rescan-library-button'])

    await clickRescan(wrapper)

    expect(vi.mocked(triggerLibraryRescan)).toHaveBeenCalledTimes(1)
    expect(wrapper.get(MESSAGE).text()).toBe('Starting scan…')
  })

  it('is absent on the Tidal tab, status line included', async () => {
    const wrapper = await mountView()
    await clickRescan(wrapper)
    expect(wrapper.find(MESSAGE).exists()).toBe(true)

    await wrapper.get('[data-testid="source-tidal"]').trigger('click')
    await flushPromises()

    expect(wrapper.find(BUTTON).exists()).toBe(false)
    expect(wrapper.find(MESSAGE).exists()).toBe(false)
  })
})

describe('LibraryView — a rescan above phone width', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('disables and spins the button until the scan is over', async () => {
    const wrapper = await mountView()
    const state = (): readonly boolean[] => [
      wrapper.get(BUTTON).attributes('disabled') !== undefined,
      wrapper.get(`${BUTTON} svg`).classes().includes('animate-spin'),
    ]
    expect(state()).toEqual([false, false])

    await clickRescan(wrapper)
    expect(state()).toEqual([true, true])

    vi.mocked(getRescanStatus).mockResolvedValue({
      ok: true,
      value: { ...scanning, scanning: false },
    })
    await vi.advanceTimersByTimeAsync(500)
    expect(state()).toEqual([false, false])
  })

  it.each([
    { language: 'en', starting: 'Starting scan…', running: 'Scanning… (discovery)' },
    {
      language: 'de',
      starting: 'Scan wird gestartet…',
      running: 'Bibliothek wird durchsucht… (discovery)',
    },
  ] as const)('reports the scan under the row only while it runs ($language)', async (expected) => {
    useI18nStore().setLanguage(expected.language)
    const wrapper = await mountView()
    expect(wrapper.find(MESSAGE).exists()).toBe(false)

    await clickRescan(wrapper)
    const message = wrapper.get(MESSAGE)
    expect(message.text()).toBe(expected.starting)
    expect(message.attributes('role')).toBe('status')
    expect(message.attributes('aria-live')).toBe('polite')
    expect(message.element.previousElementSibling).toBe(wrapper.get(FILTER_ROW).element)

    await vi.advanceTimersByTimeAsync(500)
    expect(wrapper.get(MESSAGE).text()).toBe(expected.running)

    vi.mocked(getRescanStatus).mockResolvedValue({
      ok: true,
      value: { ...scanning, scanning: false },
    })
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.find(MESSAGE).exists()).toBe(false)
  })

  it.each([
    { language: 'en', failure: 'Could not reach music server' },
    { language: 'de', failure: 'Musikserver konnte nicht erreicht werden' },
  ] as const)('reports a failed start and clears it ($language)', async (expected) => {
    vi.mocked(triggerLibraryRescan).mockResolvedValue({
      ok: false,
      error: { type: 'SERVER_ERROR', status: 503, message: 'Rescan failed' },
    })
    useI18nStore().setLanguage(expected.language)
    const wrapper = await mountView()

    await clickRescan(wrapper)
    expect(wrapper.get(MESSAGE).text()).toBe(expected.failure)
    expect(wrapper.get(BUTTON).attributes('disabled')).toBeUndefined()

    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.find(MESSAGE).exists()).toBe(false)
  })

  it('keeps the status line above the open filter popover', async () => {
    const wrapper = await mountView()
    await clickRescan(wrapper)
    await openLibraryFilters(wrapper)

    const popover = wrapper.get('[data-testid="filter-popover"]').element
    const message = wrapper.get(MESSAGE).element
    expect(message.parentElement).toBe(popover.parentElement)
    expect(message.compareDocumentPosition(popover)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})
