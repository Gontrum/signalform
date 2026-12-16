import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { ok } from '@signalform/shared'
import SearchPanel from './SearchPanel.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): { readonly isPhone: typeof isPhone } => ({ isPhone }),
}))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () => ok({ albums: [], hasMore: false })),
}))
vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok: okResult } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(okResult(null)) }
})

vi.mock('@/platform/api/searchApi', async () => {
  const { ok: okResult } = await import('@signalform/shared')
  return {
    fetchAutocomplete: vi.fn().mockResolvedValue(okResult({ suggestions: [], query: '' })),
    fetchFullResults: vi.fn().mockResolvedValue(
      okResult({
        tracks: [
          {
            id: 'track-1',
            title: 'Track 1',
            artist: 'Artist 1',
            album: 'Album 1',
            url: 'file:///1.flac',
            source: 'local',
          },
        ],
        albums: [],
        artists: [],
        tags: [],
        query: 'test',
        totalResults: 1,
      }),
    ),
  }
})

const { mockGetConfig } = vi.hoisted(() => ({ mockGetConfig: vi.fn() }))

vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn(),
  searchTags: vi.fn(async () => []),
}))

const MODES = [
  { mode: 'home', path: '/', paneTestId: 'search-home' },
  { mode: 'results', path: '/?q=test&full=true', paneTestId: 'full-results-list' },
] as const

const mountPanel = async (path: string, phone = false): Promise<VueWrapper> => {
  isPhone.value = phone
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], path)
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const declaredVerticalScrollers = (wrapper: VueWrapper): readonly (string | undefined)[] =>
  wrapper
    .findAll('*')
    .filter((element) =>
      element.classes().some((name) => /^(?:[a-z]+:)*overflow-(?:y-)?(?:auto|scroll)$/.test(name)),
    )
    .map((element) => element.attributes('data-testid'))

describe('SearchPanel — page frame', () => {
  beforeEach(() => {
    setupTestEnv()
    mockGetConfig.mockResolvedValue(ok({ personalRadioEnabled: false }))
  })

  describe.each(MODES)('in $mode mode', ({ path, paneTestId }) => {
    it('has a white, unpadded root', async () => {
      const wrapper = await mountPanel(path)

      expect(wrapper.get('[data-testid="search-container"]').classes()).toEqual([
        'flex',
        'h-full',
        'flex-col',
        'bg-surface',
      ])
    })

    it('pads the pane sideways and its column vertically', async () => {
      const wrapper = await mountPanel(path)

      const paneClasses = wrapper.get(`[data-testid="${paneTestId}"]`).classes()
      expect(paneClasses).toEqual(expect.arrayContaining(['min-h-0', 'flex-1', 'px-4', 'sm:px-6']))
      expect(paneClasses.filter((name) => /^(?:[a-z]+:)*p[ytb]?-/.test(name))).toEqual([])
      expect(wrapper.get(`[data-testid="${paneTestId}"] > div`).classes()).toContain('py-4')
    })

    it('declares the pane as its only vertical scroller', async () => {
      const wrapper = await mountPanel(path)

      expect(declaredVerticalScrollers(wrapper)).toEqual([paneTestId])
    })

    it('renders the phone header as a direct child of the root', async () => {
      const wrapper = await mountPanel(path, true)

      expect(wrapper.get('[data-testid="page-header"]').element.parentElement).toBe(
        wrapper.get('[data-testid="search-container"]').element,
      )
    })
  })

  it('starts the results at the top after a scrolled home', async () => {
    const wrapper = await mountPanel('/')
    const pane = wrapper.get('[data-testid="search-home"]').element
    pane.scrollTo(0, 120)
    expect(pane.scrollTop).toBe(120)

    const input = wrapper.get('[data-testid="search-input"]')
    await input.setValue('test')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(wrapper.get('[data-testid="full-results-list"]').element.scrollTop).toBe(0)
    expect(wrapper.get('[data-testid="search-input"]').element).toBe(input.element)
  })

  it('starts the home at the top after scrolled results', async () => {
    const wrapper = await mountPanel('/?q=test&full=true')
    const pane = wrapper.get('[data-testid="full-results-list"]').element
    pane.scrollTo(0, 400)
    expect(pane.scrollTop).toBe(400)

    await wrapper.get('[data-testid="back-button"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="search-home"]').element.scrollTop).toBe(0)
  })

  it.each(MODES)('never centres the column in $mode mode', async ({ path, paneTestId }) => {
    const wrapper = await mountPanel(path)

    expect(wrapper.get(`[data-testid="${paneTestId}"]`).classes()).toEqual([
      'min-h-0',
      'flex-1',
      'overflow-y-auto',
      'px-4',
      'sm:px-6',
      'scroll-pt-18',
      'has-[.sticky:focus-within]:scroll-pt-0',
    ])
    expect(wrapper.get(`[data-testid="${paneTestId}"] > div`).classes()).toEqual(['py-4'])
  })
})
