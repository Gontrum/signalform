import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { ok } from '@signalform/shared'
import SearchPanel from './SearchPanel.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import { useUserStore } from '@/domains/user/shell/useUserStore'
import { useI18nStore } from '@/app/i18nStore'
import { useToastStore } from '@/app/toastStore'
import type { ApiUser } from '@/platform/api/usersApi'

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): Record<string, ReturnType<typeof ref<boolean>>> => ({
    isPhone: ref(false),
    isTablet: ref(false),
    isDesktop: ref(true),
  }),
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
    fetchFullResults: vi.fn(),
  }
})

vi.mock('@/platform/api/playbackApi', async () => {
  const { ok: okResult } = await import('@signalform/shared')
  return {
    insertAndPlay: vi.fn().mockResolvedValue(okResult(undefined)),
    playAlbum: vi.fn().mockResolvedValue(okResult(undefined)),
    getPlaybackStatus: vi
      .fn()
      .mockResolvedValue(
        okResult({ status: 'stopped', currentTime: 0, currentTrack: null, queuePreview: [] }),
      ),
  }
})

const { mockGetConfig, mockStartLovedRadio, mockStartPersonalRadio } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  mockStartLovedRadio: vi.fn(),
  mockStartPersonalRadio: vi.fn(),
}))

vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn(),
  searchTags: vi.fn(async () => []),
}))
vi.mock('@/platform/api/lovedRadioApi', () => ({ startLovedRadio: mockStartLovedRadio }))
vi.mock('@/platform/api/personalRadioApi', () => ({
  startPersonalRadio: mockStartPersonalRadio,
}))

const ada: ApiUser = {
  id: 'u1',
  name: 'Ada',
  listenBrainzUsername: 'ada_lb',
  hasListenBrainzToken: true,
}
const ben: ApiUser = { id: 'u2', name: 'Ben', hasListenBrainzToken: false }

const HINT = 'No ListenBrainz account for this profile.'
const SETUP_HINT = 'ListenBrainz is not set up. Add your ListenBrainz username in Settings.'

const mountPanel = async (
  globalUsername: string | undefined,
  profiles: readonly ApiUser[],
  selectedUserId: string | undefined,
): Promise<VueWrapper> => {
  mockGetConfig.mockResolvedValue(
    ok({
      personalRadioEnabled: true,
      hasListenBrainzToken: globalUsername !== undefined,
      ...(globalUsername !== undefined ? { listenBrainzUsername: globalUsername } : {}),
    }),
  )
  const userStore = useUserStore()
  userStore.$patch({ users: profiles, selectedUserId: selectedUserId })

  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const exists = (wrapper: VueWrapper, testId: string): boolean =>
  wrapper.find(`[data-testid="${testId}"]`).exists()

describe('SearchPanel — radio per profile', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    mockStartLovedRadio.mockResolvedValue({ tracksAdded: 1 })
    mockStartPersonalRadio.mockResolvedValue({ tracksAdded: 1, seedArtists: [] })
  })

  it('hides both radios and shows the profile hint when the selected profile of two has no account although the global one exists', async () => {
    const wrapper = await mountPanel('shared_lb', [ada, ben], 'u2')

    expect(exists(wrapper, 'personal-radio-button')).toBe(false)
    expect(exists(wrapper, 'loved-radio-button')).toBe(false)
    expect(wrapper.find('[data-testid="radio-profile-listenbrainz-hint"]').text()).toContain(HINT)
  })

  it('offers both radios when the selected profile has its own account and the global one is missing', async () => {
    const wrapper = await mountPanel(undefined, [ada, ben], 'u1')

    expect(exists(wrapper, 'personal-radio-button')).toBe(true)
    expect(exists(wrapper, 'loved-radio-button')).toBe(true)
    expect(exists(wrapper, 'radio-profile-listenbrainz-hint')).toBe(false)
  })

  it('replaces the radios with a settings hint when an installation without profiles has no account', async () => {
    const wrapper = await mountPanel(undefined, [], undefined)

    expect(exists(wrapper, 'personal-radio-button')).toBe(false)
    expect(exists(wrapper, 'loved-radio-button')).toBe(false)
    expect(wrapper.find('[data-testid="radio-profile-listenbrainz-hint"]').text()).toBe(SETUP_HINT)
  })

  it('replaces the radios with a settings hint when the sole profile has no account and no global username exists', async () => {
    const wrapper = await mountPanel(undefined, [ben], 'u2')

    expect(exists(wrapper, 'personal-radio-button')).toBe(false)
    expect(wrapper.find('[data-testid="radio-profile-listenbrainz-hint"]').text()).toBe(SETUP_HINT)
  })

  it('shows the settings hint in German', async () => {
    useI18nStore().setLanguage('de')
    const wrapper = await mountPanel(undefined, [], undefined)

    expect(wrapper.find('[data-testid="radio-profile-listenbrainz-hint"]').text()).toBe(
      'ListenBrainz ist nicht eingerichtet. Trage in den Einstellungen deinen ListenBrainz-Namen ein.',
    )
  })

  it('offers the radios without a hint when the sole profile uses the global account', async () => {
    const wrapper = await mountPanel('shared_lb', [ben], 'u2')

    expect(exists(wrapper, 'personal-radio-button')).toBe(true)
    expect(exists(wrapper, 'radio-profile-listenbrainz-hint')).toBe(false)
  })

  it('shows no hint while personal radio is disabled', async () => {
    mockGetConfig.mockResolvedValue(ok({ personalRadioEnabled: false }))
    useUserStore().$patch({ users: [], selectedUserId: undefined })
    const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
    const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
    await flushPromises()

    expect(exists(wrapper, 'radio-profile-listenbrainz-hint')).toBe(false)
  })

  it.each([
    ['personal-radio-button', mockStartPersonalRadio],
    ['loved-radio-button', mockStartLovedRadio],
  ])(
    'shows the account hint instead of an error toast when %s is rejected for a missing account',
    async (buttonId, startMock) => {
      startMock.mockResolvedValue('listenbrainz-not-configured')
      const wrapper = await mountPanel('shared_lb', [], undefined)
      expect(exists(wrapper, 'radio-profile-listenbrainz-hint')).toBe(false)

      await wrapper.find(`[data-testid="${buttonId}"]`).trigger('click')
      await flushPromises()

      expect(useToastStore().current).toBeUndefined()
      expect(wrapper.find('[data-testid="radio-profile-listenbrainz-hint"]').text()).toBe(
        SETUP_HINT,
      )
    },
  )
})
