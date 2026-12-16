import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

const { mockGetConfig } = vi.hoisted(() => ({ mockGetConfig: vi.fn() }))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () =>
    ok({
      albums: [{ id: '7', title: 'Zebra', artist: 'Nova', releaseYear: null, coverArtUrl: '' }],
      hasMore: false,
    }),
  ),
}))
vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(async () => []),
  startGenreRadio: vi.fn(),
}))

const ALBUM = '[data-testid="recently-added-album"]'
const INPUT = '[data-testid="search-input"]'

const focusedTestId = (): string | null | undefined =>
  document.activeElement?.getAttribute('data-testid')

const addOutsideButton = (): HTMLButtonElement => {
  const button = document.createElement('button')
  button.setAttribute('data-testid', 'outside')
  document.body.append(button)
  return button
}

const mountWithLateConfig = async (): Promise<{
  readonly wrapper: VueWrapper
  readonly settleConfig: () => Promise<void>
}> => {
  const pending = Promise.withResolvers<unknown>()
  mockGetConfig.mockReturnValue(pending.promise)
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], '/')
  const wrapper = mount(SearchPanel, {
    attachTo: document.body,
    global: { plugins: [router] },
  })
  await flushPromises()
  return {
    wrapper,
    settleConfig: async (): Promise<void> => {
      pending.resolve(ok({ personalRadioEnabled: false }))
      await flushPromises()
    },
  }
}

enableAutoUnmount(afterEach)

describe('SearchPanel — focus when the config settles late', () => {
  beforeEach(() => {
    setupTestEnv()
    document.body.replaceChildren()
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('focuses the field when nothing has focus', async () => {
    const { settleConfig } = await mountWithLateConfig()
    expect(focusedTestId()).toBeNull()

    await settleConfig()

    expect(focusedTestId()).toBe('search-input')
  })

  it('takes the focus from the control that led here', async () => {
    addOutsideButton().focus()
    const { settleConfig } = await mountWithLateConfig()
    expect(focusedTestId()).toBe('outside')

    await settleConfig()

    expect(focusedTestId()).toBe('search-input')
  })

  it('leaves the focus on a tile the user has reached meanwhile', async () => {
    const { wrapper, settleConfig } = await mountWithLateConfig()
    wrapper.get<HTMLButtonElement>(ALBUM).element.focus()

    await settleConfig()

    expect(focusedTestId()).toBe('recently-added-album')
    expect(wrapper.find(INPUT).exists()).toBe(true)
  })
})
