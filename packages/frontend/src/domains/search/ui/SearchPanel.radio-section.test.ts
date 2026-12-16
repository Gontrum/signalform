import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { useUserStore } from '@/domains/user/shell/useUserStore'
import type { ApiUser } from '@/platform/api/usersApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

const { mockGetConfig, mockStartLovedRadio, mockStartPersonalRadio } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  mockStartLovedRadio: vi.fn(),
  mockStartPersonalRadio: vi.fn(),
}))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () =>
    ok({
      albums: [
        { id: '7', title: 'Zebra', artist: 'Nova Vale', releaseYear: null, coverArtUrl: '' },
      ],
      hasMore: false,
    }),
  ),
}))
vi.mock('@/platform/api/heroImageApi', () => ({
  getArtistHeroImage: vi.fn(async () => ok(null)),
}))
vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(async () =>
    ok({
      suggestions: [{ id: '1', type: 'artist' as const, artist: 'Miles Davis' }],
      query: 'miles',
    }),
  ),
  fetchFullResults: vi.fn(async () =>
    ok({ tracks: [], albums: [], artists: [], tags: [], query: '', totalResults: 0 }),
  ),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: vi.fn(),
  searchTags: vi.fn(async () => []),
}))
vi.mock('@/platform/api/lovedRadioApi', () => ({ startLovedRadio: mockStartLovedRadio }))
vi.mock('@/platform/api/personalRadioApi', () => ({ startPersonalRadio: mockStartPersonalRadio }))

const ROW = 'recently-added'
const COUNT = 'results-count'
const SECTION = 'radio-section'
const PERSONAL = 'personal-radio-button'
const LOVED = 'loved-radio-button'
const HINT = 'radio-profile-listenbrainz-hint'
const PARTS = [SECTION, HINT, PERSONAL, LOVED]

const ada: ApiUser = {
  id: 'u1',
  name: 'Ada',
  listenBrainzUsername: 'ada_lb',
  hasListenBrainzToken: true,
}
const ben: ApiUser = { id: 'u2', name: 'Ben', hasListenBrainzToken: false }

const enabledWith = (listenBrainzUsername?: string): ReturnType<typeof ok> =>
  ok({ personalRadioEnabled: true, listenBrainzUsername })

const SETUP_HINT = {
  en: 'ListenBrainz is not set up. Add your ListenBrainz username in Settings.',
  de: 'ListenBrainz ist nicht eingerichtet. Trage in den Einstellungen deinen ListenBrainz-Namen ein.',
}
const PROFILE_HINT = {
  en: 'No ListenBrainz account for this profile. Plays are not scrobbled, and loves and personal radio are unavailable.',
  de: 'Kein ListenBrainz-Account für dieses Profil. Wiedergaben werden nicht gescrobbelt, Loves und persönliches Radio sind nicht verfügbar.',
}

const mountPanel = async (path = '/'): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], path)
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const shownOf = (wrapper: VueWrapper, testIds: readonly string[]): readonly string[] =>
  wrapper
    .findAll('[data-testid]')
    .map((element) => element.attributes('data-testid') ?? '')
    .filter((testId) => testIds.includes(testId))

enableAutoUnmount(afterEach)

describe('SearchPanel — radio section on home', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    mockGetConfig.mockResolvedValue(enabledWith('shared_lb'))
    mockStartLovedRadio.mockResolvedValue({ tracksAdded: 1 })
    mockStartPersonalRadio.mockResolvedValue({ tracksAdded: 1, seedArtists: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows heading and both cards below the recently added row', async () => {
    const wrapper = await mountPanel()

    expect(shownOf(wrapper, [ROW, ...PARTS])).toEqual([ROW, SECTION, PERSONAL, LOVED])
    expect(wrapper.get(`[data-testid="${SECTION}"] h2`).text()).toBe('Radio')
    expect(wrapper.get(`[data-testid="${SECTION}"] h2`).classes()).toEqual(
      expect.arrayContaining(['text-lg', 'font-semibold', 'text-neutral-900']),
    )
  })

  it.each([
    ['the feature is disabled', ok({ personalRadioEnabled: false, listenBrainzUsername: 'lb' })],
    ['the config does not say', ok({ listenBrainzUsername: 'lb' })],
    ['the config cannot be loaded', err({ type: 'SERVER_ERROR', status: 503, message: 'down' })],
  ])('leaves out the whole section when %s', async (_, config) => {
    mockGetConfig.mockResolvedValue(config)
    const wrapper = await mountPanel()

    expect(shownOf(wrapper, PARTS)).toEqual([])
  })

  it('leaves out the whole section until the config has arrived', async () => {
    const config = Promise.withResolvers<ReturnType<typeof enabledWith>>()
    mockGetConfig.mockReturnValue(config.promise)
    const wrapper = await mountPanel()
    expect(shownOf(wrapper, PARTS)).toEqual([])

    config.resolve(enabledWith('shared_lb'))
    await flushPromises()

    expect(shownOf(wrapper, PARTS)).toEqual([SECTION, PERSONAL, LOVED])
  })

  it('leaves out the whole section in the results', async () => {
    const wrapper = await mountPanel('/?q=miles&full=true')

    expect(shownOf(wrapper, PARTS)).toEqual([])
  })

  describe.each(['en', 'de'] as const)('in %s', (language) => {
    beforeEach(() => {
      setupTestEnv().setLanguage(language)
    })

    it.each([
      { name: 'nobody has an account', users: [], selected: undefined, hint: SETUP_HINT },
      { name: 'the profile has no account', users: [ada, ben], selected: 'u2', hint: PROFILE_HINT },
    ])('shows only the hint below the heading when $name', async ({ users, selected, hint }) => {
      mockGetConfig.mockResolvedValue(enabledWith())
      useUserStore().$patch({ users, selectedUserId: selected })
      const wrapper = await mountPanel()

      expect(shownOf(wrapper, PARTS)).toEqual([SECTION, HINT])
      expect(wrapper.get(`[data-testid="${SECTION}"]`).text()).toBe(`Radio${hint[language]}`)
    })
  })

  it('aligns the hint with the heading', async () => {
    mockGetConfig.mockResolvedValue(enabledWith())
    const wrapper = await mountPanel()

    expect(wrapper.get(`[data-testid="${HINT}"]`).classes()).not.toContain('text-center')
  })

  it('offers both cards without a hint to a profile with its own account', async () => {
    mockGetConfig.mockResolvedValue(enabledWith())
    useUserStore().$patch({ users: [ada, ben], selectedUserId: 'u1' })
    const wrapper = await mountPanel()

    expect(shownOf(wrapper, PARTS)).toEqual([SECTION, PERSONAL, LOVED])
  })

  it.each([
    [PERSONAL, mockStartPersonalRadio],
    [LOVED, mockStartLovedRadio],
  ])('adds the hint above the cards when %s is refused', async (card, start) => {
    start.mockResolvedValue('listenbrainz-not-configured')
    const wrapper = await mountPanel()

    await wrapper.get(`[data-testid="${card}"]`).trigger('click')
    await flushPromises()

    expect(shownOf(wrapper, PARTS)).toEqual([SECTION, HINT, PERSONAL, LOVED])
  })

  it.each([
    [PERSONAL, mockStartPersonalRadio, mockStartLovedRadio],
    [LOVED, mockStartLovedRadio, mockStartPersonalRadio],
  ])('starts only its own radio from %s', async (card, start, otherStart) => {
    const wrapper = await mountPanel()

    await wrapper.get(`[data-testid="${card}"]`).trigger('click')
    await flushPromises()

    expect(start).toHaveBeenCalledOnce()
    expect(otherStart).not.toHaveBeenCalled()
  })

  it('keeps the suggestion count between row and section', async () => {
    const wrapper = await mountPanel()
    vi.useFakeTimers()

    await wrapper.get('[data-testid="search-input"]').setValue('miles')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    expect(shownOf(wrapper, [ROW, COUNT, SECTION])).toEqual([ROW, COUNT, SECTION])
  })
})
