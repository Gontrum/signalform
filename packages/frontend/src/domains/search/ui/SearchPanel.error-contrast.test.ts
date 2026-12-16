import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

const { mockGetConfig, mockFetchFullResults } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  mockFetchFullResults: vi.fn(),
}))

vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(),
  fetchFullResults: mockFetchFullResults,
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn().mockResolvedValue(null),
  searchTags: vi.fn(async () => [{ name: 'nova', count: 0, url: 'https://example.com' }]),
}))
vi.mock('@/platform/api/personalRadioApi', () => ({
  startPersonalRadio: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/platform/api/lovedRadioApi', () => ({
  startLovedRadio: vi.fn().mockResolvedValue(null),
}))

const FULL_RESULTS_PATH = '/?q=nova&full=true'

const mountPanel = async (path: string): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], path)
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const expectReadableError = (wrapper: VueWrapper, selector: string): void => {
  const classes = wrapper.get(selector).classes()
  expect(classes).toContain('text-error-content')
  expect(classes).not.toContain('text-error')
}

describe('SearchPanel — error text contrast', () => {
  beforeEach(() => {
    setupTestEnv()
    mockGetConfig.mockResolvedValue(
      ok({
        personalRadioEnabled: true,
        hasListenBrainzToken: true,
        listenBrainzUsername: 'shared_lb',
      }),
    )
    mockFetchFullResults.mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 503, message: 'boom' }),
    )
  })

  it.each([
    {
      path: FULL_RESULTS_PATH,
      button: 'genre-radio-from-search-button',
      error: 'genre-radio-search-error',
    },
    { path: '/', button: 'personal-radio-button', error: 'personal-radio-error' },
    { path: '/', button: 'loved-radio-button', error: 'loved-radio-error' },
  ])('shows $error in the dark error colour', async ({ path, button, error }) => {
    const wrapper = await mountPanel(path)
    await wrapper.get(`[data-testid="${button}"]`).trigger('click')
    await flushPromises()

    expectReadableError(wrapper, `[data-testid="${error}"]`)
  })

  it('shows the full results error message in the dark error colour', async () => {
    const wrapper = await mountPanel(FULL_RESULTS_PATH)

    expect(wrapper.get('[data-testid="full-results-error"] p').text()).toBe('boom')
    expectReadableError(wrapper, '[data-testid="full-results-error"] p')
  })
})
