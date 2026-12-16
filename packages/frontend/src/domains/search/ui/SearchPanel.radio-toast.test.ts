import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { useToastStore } from '@/app/toastStore'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

const { mockGetConfig, mockStartLovedRadio, mockStartPersonalRadio } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  mockStartLovedRadio: vi.fn(),
  mockStartPersonalRadio: vi.fn(),
}))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () => ok({ albums: [], hasMore: false })),
}))
vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return mockPlaybackApiModule()
})
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(),
  fetchFullResults: vi.fn(),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn(),
  searchTags: vi.fn(async () => []),
}))
vi.mock('@/platform/api/lovedRadioApi', () => ({ startLovedRadio: mockStartLovedRadio }))
vi.mock('@/platform/api/personalRadioApi', () => ({
  startPersonalRadio: mockStartPersonalRadio,
}))

const PERSONAL = {
  button: 'personal-radio-button',
  start: mockStartPersonalRadio,
  started: { tracksAdded: 1, seedArtists: [] },
}
const LOVED = {
  button: 'loved-radio-button',
  start: mockStartLovedRadio,
  started: { tracksAdded: 1 },
}

enableAutoUnmount(afterEach)

const mountPanel = async (): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const clickButton = async (wrapper: VueWrapper, button: string): Promise<void> => {
  await wrapper.get(`[data-testid="${button}"]`).trigger('click')
  await flushPromises()
}

describe('SearchPanel — toast after a failed radio start', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    setupTestEnv()
    mockGetConfig.mockResolvedValue(
      ok({ personalRadioEnabled: true, listenBrainzUsername: 'ada_lb' }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    useToastStore().dismiss()
  })

  it.each([
    { ...PERSONAL, language: 'en', message: 'Could not start Personal Radio' },
    { ...LOVED, language: 'en', message: 'Could not start Loved Tracks Radio' },
    {
      ...PERSONAL,
      language: 'de',
      message: 'Persönliches Radio konnte nicht gestartet werden',
    },
    {
      ...LOVED,
      language: 'de',
      message: 'Lieblingstitel-Radio konnte nicht gestartet werden',
    },
  ] as const)('$button, $language: "$message"', async ({ button, start, language, message }) => {
    setupTestEnv().setLanguage(language)
    start.mockResolvedValue(null)
    const wrapper = await mountPanel()

    await clickButton(wrapper, button)

    const toast = useToastStore().current
    expect(toast).toMatchObject({ message, variant: 'error' })
    expect(toast?.action).toBeUndefined()
    expect(wrapper.text()).not.toContain(message)
    expect(wrapper.get(`[data-testid="${button}"]`).attributes('disabled')).toBeUndefined()
  })

  it.each([
    { ...PERSONAL, label: 'Personal Radio', message: 'Could not start Personal Radio' },
    { ...LOVED, label: 'Loved Tracks Radio', message: 'Could not start Loved Tracks Radio' },
  ])(
    'shows a toast and releases $button when the request never arrives',
    async ({ button, start, label, message }) => {
      const { startPersonalRadio } = await vi.importActual<
        typeof import('@/platform/api/personalRadioApi')
      >('@/platform/api/personalRadioApi')
      const { startLovedRadio } = await vi.importActual<
        typeof import('@/platform/api/lovedRadioApi')
      >('@/platform/api/lovedRadioApi')
      start.mockImplementation(start === mockStartLovedRadio ? startLovedRadio : startPersonalRadio)
      const request = Promise.withResolvers<Response>()
      const wrapper = await mountPanel()
      vi.stubGlobal(
        'fetch',
        vi.fn(() => request.promise),
      )
      const radioButton = wrapper.get(`[data-testid="${button}"]`)
      const title = radioButton.get('[data-testid="radio-card-title"]')

      await radioButton.trigger('click')
      expect(title.text()).toBe('Starting…')
      expect(radioButton.attributes('disabled')).toBeDefined()
      request.reject(new TypeError('Failed to fetch'))
      await flushPromises()

      expect(useToastStore().current).toMatchObject({ message, variant: 'error' })
      expect(title.text()).toBe(label)
      expect(radioButton.attributes('disabled')).toBeUndefined()
    },
  )

  it.each([PERSONAL, LOVED])(
    'shows no toast when $button starts the radio',
    async ({ button, start, started }) => {
      start.mockResolvedValue(started)
      const wrapper = await mountPanel()

      await clickButton(wrapper, button)

      expect(start).toHaveBeenCalledOnce()
      expect(useToastStore().current).toBeUndefined()
    },
  )

  it.each([PERSONAL, LOVED])(
    'shows the hint and no toast when $button lacks a ListenBrainz account',
    async ({ button, start }) => {
      start.mockResolvedValue('listenbrainz-not-configured')
      const wrapper = await mountPanel()

      await clickButton(wrapper, button)

      expect(wrapper.find('[data-testid="radio-profile-listenbrainz-hint"]').exists()).toBe(true)
      expect(useToastStore().current).toBeUndefined()
    },
  )

  it.each([PERSONAL, LOVED])(
    'shows a new toast when retrying $button fails again',
    async ({ button, start }) => {
      start.mockResolvedValue(null)
      const wrapper = await mountPanel()
      await clickButton(wrapper, button)
      const first = useToastStore().current

      await clickButton(wrapper, button)

      const second = useToastStore().current
      expect(second?.message).toBe(first?.message)
      expect(second?.id).toBeGreaterThan(first?.id ?? Infinity)
    },
  )

  it.each([PERSONAL, LOVED])(
    'closes the toast when retrying $button succeeds',
    async ({ button, start, started }) => {
      start.mockResolvedValueOnce(null).mockResolvedValueOnce(started)
      const wrapper = await mountPanel()
      await clickButton(wrapper, button)
      expect(useToastStore().current).toBeDefined()

      await clickButton(wrapper, button)

      expect(useToastStore().current).toBeUndefined()
    },
  )
})
