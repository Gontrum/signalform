import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from '@/platform/ui/buttons'
import SearchPanel from './SearchPanel.vue'

const { mockGetConfig, mockFetchFullResults } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  mockFetchFullResults: vi.fn(),
}))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () => ok({ albums: [], hasMore: false })),
}))
vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn(),
  searchTags: vi.fn(async () => [{ name: 'nova', count: 0, url: 'https://example.com' }]),
}))
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(),
  fetchFullResults: mockFetchFullResults,
}))

const mountPanel = async (path: string): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], path)
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('SearchPanel — button styles', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    mockGetConfig.mockResolvedValue(
      ok({
        personalRadioEnabled: true,
        hasListenBrainzToken: true,
        listenBrainzUsername: 'shared_lb',
      }),
    )
    mockFetchFullResults.mockResolvedValue(err({ type: 'SERVER_ERROR', message: 'boom' }))
  })

  it.each([
    ['genre-radio-from-search-button', '/?q=nova&full=true'],
    ['personal-radio-button', '/'],
    ['loved-radio-button', '/'],
  ])('styles %s as a secondary button', async (testId, path) => {
    const wrapper = await mountPanel(path)

    const classes = wrapper.get(`[data-testid="${testId}"]`).classes()
    expect(classes).toEqual(BUTTON_SECONDARY_CLASS.split(' '))
    expect(classes).not.toContain('bg-selected')
  })

  it('styles the clear button as an icon button inside the right edge of the field', async () => {
    const wrapper = await mountPanel('/?q=nova&full=true')

    const classes = wrapper.get('[data-testid="back-button"]').classes()
    expect(classes).toEqual([
      ...ICON_BUTTON_CLASS.split(' '),
      'absolute',
      'right-1',
      'top-1/2',
      '-translate-y-1/2',
    ])
    expect(classes).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11']))
  })

  it('styles the retry button as the primary action and searches again on click', async () => {
    const wrapper = await mountPanel('/?q=nova&full=true')

    const retry = wrapper.get('[data-testid="full-results-retry"]')
    expect(retry.classes()).toEqual([...BUTTON_PRIMARY_CLASS.split(' '), 'mt-4'])
    expect(retry.classes()).toContain('bg-accent-fill')
    expect(retry.classes()).not.toContain('bg-accent-marker')

    const callsBefore = mockFetchFullResults.mock.calls.length
    await retry.trigger('click')
    await flushPromises()

    expect(mockFetchFullResults.mock.calls.length).toBe(callsBefore + 1)
  })
})
