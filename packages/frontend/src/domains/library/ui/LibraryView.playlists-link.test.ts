import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import LibraryView from './LibraryView.vue'
import type { VueWrapper } from '@vue/test-utils'
import type { Router } from 'vue-router'
import { useI18nStore } from '@/app/i18nStore'
import { setupTestEnv, createTestRouter } from '@/test-utils'

const isPhone = ref(true)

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

import { getLibraryAlbums, getLibraryArtists, getLibraryGenres } from '@/platform/api/libraryApi'
import { getTidalAlbums, getTidalFeaturedAlbums } from '@/platform/api/tidalAlbumsApi'

const LINK = '[data-testid="library-playlists-link"]'
const HEADER = '[data-testid="page-header"]'
const ROW = '[data-testid="library-controls-row"]'

const LAYOUTS = [
  { layout: 'phone', phone: true, home: HEADER },
  { layout: 'desktop', phone: false, home: ROW },
] as const

const mountView = async (
  phone: boolean,
): Promise<{ readonly wrapper: VueWrapper; readonly router: Router }> => {
  isPhone.value = phone
  const router = await createTestRouter(
    [
      { path: '/library', name: 'library', component: LibraryView },
      { path: '/album/:albumId', name: 'album-detail', component: { template: '<div />' } },
      { path: '/playlists', name: 'playlists', component: { template: '<div />' } },
    ],
    '/library',
  )
  const wrapper = mount(LibraryView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

const click = async (wrapper: VueWrapper, testId: string): Promise<void> => {
  await wrapper.find(`[data-testid="${testId}"]`).trigger('click')
  await flushPromises()
}

const childTestIds = (wrapper: VueWrapper, selector: string): readonly (string | null)[] =>
  Array.from(wrapper.find(selector).element.children).map((child) =>
    child.getAttribute('data-testid'),
  )

const expectSingleLinkIn = (wrapper: VueWrapper, home: string): void => {
  expect(wrapper.findAll(LINK)).toHaveLength(1)
  expect(wrapper.findAll(`${home} ${LINK}`)).toHaveLength(1)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  setupTestEnv()
  vi.mocked(getLibraryAlbums).mockResolvedValue({
    ok: true,
    value: {
      albums: [
        {
          id: '1',
          title: 'Kid A',
          artist: 'Radiohead',
          releaseYear: 2000,
          coverArtUrl: 'http://localhost:9000/music/1/cover.jpg',
        },
      ],
      hasMore: false,
    },
  })
  vi.mocked(getLibraryArtists).mockResolvedValue({
    ok: true,
    value: { artists: [{ id: 'a1', name: 'Radiohead' }], hasMore: false },
  })
  vi.mocked(getLibraryGenres).mockResolvedValue({ ok: true, value: [] })
  vi.mocked(getTidalAlbums).mockResolvedValue({
    ok: true,
    value: {
      albums: [
        {
          id: '1.0.1.0',
          title: 'Tidal Album',
          artist: 'Tidal Artist',
          coverArtUrl: 'https://resources.tidal.com/images/1/320x320.jpg',
        },
      ],
      totalCount: 1,
    },
  })
  vi.mocked(getTidalFeaturedAlbums).mockResolvedValue({
    ok: true,
    value: { albums: [], totalCount: 0 },
  })
})

describe('LibraryView — the playlists link', () => {
  it('sits left of the rescan button in the app bar on a phone', async () => {
    const { wrapper } = await mountView(true)

    expectSingleLinkIn(wrapper, HEADER)
    expect(wrapper.find(`${ROW} ${LINK}`).exists()).toBe(false)
    expect(wrapper.find(LINK).element.nextElementSibling?.getAttribute('data-testid')).toBe(
      'rescan-library-button',
    )
  })

  it('sits between the browse switch and the view toggle on desktop', async () => {
    const { wrapper } = await mountView(false)

    expectSingleLinkIn(wrapper, ROW)
    expect(childTestIds(wrapper, ROW)).toEqual([
      'source-selector',
      'browse-mode-toggle',
      'library-playlists-link',
      'view-toggle',
    ])
    expect(wrapper.find('[data-testid="view-toggle"]').classes()).toContain('ml-auto')
  })

  it.each(LAYOUTS)('stays on the Tidal tab ($layout)', async ({ phone, home }) => {
    const { wrapper } = await mountView(phone)

    await click(wrapper, 'source-tidal')

    expect(wrapper.find('[data-testid="source-tidal"]').attributes('aria-selected')).toBe('true')
    expectSingleLinkIn(wrapper, home)
  })

  it.each(LAYOUTS)('stays in artist mode ($layout)', async ({ phone, home }) => {
    const { wrapper } = await mountView(phone)

    await click(wrapper, 'browse-mode-artists')

    expect(wrapper.find('[data-testid="browse-mode-artists"]').attributes('aria-pressed')).toBe(
      'true',
    )
    expectSingleLinkIn(wrapper, home)
  })

  it.each(LAYOUTS)('opens the playlists screen ($layout)', async ({ phone }) => {
    const { wrapper, router } = await mountView(phone)
    expect(router.currentRoute.value.path).toBe('/library')

    await click(wrapper, 'library-playlists-link')

    expect(router.currentRoute.value.path).toBe('/playlists')
  })

  it.each(LAYOUTS)('is labelled in English and German ($layout)', async ({ phone }) => {
    const { wrapper } = await mountView(phone)
    expect(wrapper.find(LINK).text()).toBe('Playlists')

    useI18nStore().setLanguage('de')
    await nextTick()

    expect(wrapper.find(LINK).text()).toBe('Playlists')
  })

  it.each(LAYOUTS)(
    'is a 44px target with the global focus outline ($layout)',
    async ({ phone }) => {
      const { wrapper } = await mountView(phone)

      const classes = wrapper.find(LINK).classes()

      expect(classes).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11', 'whitespace-nowrap']))
      expect(classes.includes('-outline-offset-2')).toBe(phone)
      expect(
        classes.filter((name) => /(^|:)outline-(none|hidden)$|^focus(-visible)?:/.test(name)),
      ).toEqual([])
    },
  )
})
