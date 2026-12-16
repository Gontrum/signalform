import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { computed, nextTick } from 'vue'
import type { Router } from 'vue-router'
import MiniPlayer from './MiniPlayer.vue'
import { usePhonePlaybackShortcut } from '@/domains/playback/shell/usePhonePlaybackShortcut'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import type { TrackInfo } from '@/domains/playback/core/types'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/domains/playback/shell/usePhonePlaybackShortcut', () => ({
  usePhonePlaybackShortcut: vi.fn(),
}))

const mockUsePhonePlaybackShortcut = vi.mocked(usePhonePlaybackShortcut)

type PlaybackShortcutState = {
  readonly title?: string
  readonly artist?: string
  readonly coverArtUrl?: string
  readonly isPlaying?: boolean
  readonly hasQueuedTracks?: boolean
  readonly shouldShow?: boolean
}

// Drives a real playback store so the mini-player reads a correctly-typed store,
// while the shortcut composable's derived flags are stubbed for control.
const stubPhonePlaybackShortcut = (state: PlaybackShortcutState = {}): void => {
  const playbackStore = usePlaybackStore()
  const hasTrack = state.title !== undefined || state.artist !== undefined
  playbackStore.$patch({
    currentTrack: hasTrack
      ? {
          id: '1',
          title: state.title ?? '',
          artist: state.artist ?? '',
          album: 'Test Album',
          url: 'track://1',
          coverArtUrl: state.coverArtUrl,
        }
      : null,
    isPlaying: state.isPlaying ?? false,
    isPaused: false,
  })

  mockUsePhonePlaybackShortcut.mockReturnValue({
    playbackStore,
    hasQueuedTracks: computed(() => state.hasQueuedTracks ?? false),
    shouldShowPhonePlaybackShortcut: computed(() => state.shouldShow ?? true),
  })
}

const mountMiniPlayer = async (): Promise<{
  readonly wrapper: VueWrapper
  readonly router: Router
}> => {
  const router = await createTestRouter([
    { path: '/', component: { template: '<div />' } },
    { path: '/now-playing', name: 'now-playing', component: { template: '<div />' } },
  ])
  const wrapper = mount(MiniPlayer, { global: { plugins: [router] } })
  return { wrapper, router }
}

describe('MiniPlayer', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the current track title and artist when a track is playing', async () => {
    stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist', isPlaying: true })

    const { wrapper } = await mountMiniPlayer()

    expect(wrapper.find('[data-testid="mini-player-bar"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mini-player-title"]').text()).toBe('Test Track')
    expect(wrapper.find('[data-testid="mini-player-artist"]').text()).toBe('Test Artist')
  })

  it('is not rendered when the phone playback shortcut should be hidden', async () => {
    stubPhonePlaybackShortcut({ shouldShow: false })

    const { wrapper } = await mountMiniPlayer()

    expect(wrapper.find('[data-testid="mini-player-bar"]').exists()).toBe(false)
  })

  it('navigates to Now Playing when the mini-player is clicked', async () => {
    stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist' })

    const { wrapper, router } = await mountMiniPlayer()

    await wrapper.find('[data-testid="mini-player"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/now-playing')
  })

  it('skips to the next track exactly once without navigating', async () => {
    stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist', isPlaying: true })
    const { wrapper, router } = await mountMiniPlayer()
    const skipSpy = vi.spyOn(usePlaybackStore(), 'skipToNext').mockResolvedValue(undefined)
    const next = wrapper.get<HTMLButtonElement>('[data-testid="mini-player-next"]')

    expect(next.element.disabled).toBe(false)
    next.element.click()
    await flushPromises()

    expect(skipSpy).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/')
  })

  it.each([
    { state: 'only queued tracks exist', title: undefined, isLoading: false },
    { state: 'a request is loading', title: 'Test Track', isLoading: true },
  ])('disables the next button while $state', async ({ title, isLoading }) => {
    stubPhonePlaybackShortcut({ title, hasQueuedTracks: true })
    usePlaybackStore().$patch({ isLoading })
    const { wrapper, router } = await mountMiniPlayer()
    const skipSpy = vi.spyOn(usePlaybackStore(), 'skipToNext').mockResolvedValue(undefined)
    const next = wrapper.get<HTMLButtonElement>('[data-testid="mini-player-next"]')

    expect(next.element.disabled).toBe(true)
    expect(next.classes()).toEqual(
      expect.arrayContaining(['disabled:opacity-50', 'disabled:cursor-not-allowed']),
    )
    next.element.click()
    await flushPromises()

    expect(skipSpy).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('names the next button in both languages', async () => {
    const i18nStore = setupTestEnv()
    stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist' })
    const { wrapper } = await mountMiniPlayer()
    const next = wrapper.get('[data-testid="mini-player-next"]')

    expect(next.attributes('aria-label')).toBe('Skip to next track')

    i18nStore.setLanguage('de')
    await nextTick()

    expect(next.attributes('aria-label')).toBe('Zum nächsten Titel springen')
  })

  it('toggles playback without navigating when playing (calls pause)', async () => {
    stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist', isPlaying: true })

    const { wrapper, router } = await mountMiniPlayer()
    const playbackStore = usePlaybackStore()
    const pauseSpy = vi.spyOn(playbackStore, 'pause').mockResolvedValue(undefined)
    const resumeSpy = vi.spyOn(playbackStore, 'resume').mockResolvedValue(undefined)

    await wrapper.find('[data-testid="mini-player-playpause"]').trigger('click')
    await flushPromises()

    expect(pauseSpy).toHaveBeenCalledTimes(1)
    expect(resumeSpy).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('toggles playback without navigating when paused (calls resume)', async () => {
    const playbackStore = usePlaybackStore()
    playbackStore.$patch({
      currentTrack: {
        id: '1',
        title: 'Test Track',
        artist: 'Test Artist',
        album: 'Test Album',
        url: 'track://1',
      },
      isPlaying: false,
      isPaused: true,
    })

    mockUsePhonePlaybackShortcut.mockReturnValue({
      playbackStore,
      hasQueuedTracks: computed(() => false),
      shouldShowPhonePlaybackShortcut: computed(() => true),
    })

    const { wrapper, router } = await mountMiniPlayer()
    const pauseSpy = vi.spyOn(playbackStore, 'pause').mockResolvedValue(undefined)
    const resumeSpy = vi.spyOn(playbackStore, 'resume').mockResolvedValue(undefined)

    await wrapper.find('[data-testid="mini-player-playpause"]').trigger('click')
    await flushPromises()

    expect(resumeSpy).toHaveBeenCalledTimes(1)
    expect(pauseSpy).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('falls back to queue labels when only queued tracks exist', async () => {
    stubPhonePlaybackShortcut({ hasQueuedTracks: true })

    const { wrapper } = await mountMiniPlayer()

    expect(wrapper.find('[data-testid="mini-player-title"]').text()).toBe('Queue')
    expect(wrapper.find('[data-testid="mini-player-artist"]').text()).toBe('View Full Queue')
  })

  it.each([
    { icon: 'pause', testId: 'mini-player-playpause', isPlaying: true, path: 'M6 19h4V5H6' },
    { icon: 'play', testId: 'mini-player-playpause', isPlaying: false, path: 'M8 5v14l11-7z' },
    { icon: 'next', testId: 'mini-player-next', isPlaying: true, path: 'M6 18l8.5-6L6 6v12z' },
  ])('colours the $icon icon as an action', async ({ testId, isPlaying, path }) => {
    stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist', isPlaying })
    const { wrapper } = await mountMiniPlayer()

    const icon = wrapper.get(`[data-testid="${testId}"] svg`)
    expect(icon.get('path').attributes('d')).toContain(path)
    expect(icon.attributes('aria-hidden')).toBe('true')
    expect(icon.classes()).toContain('text-accent-600')
    expect(icon.classes()).not.toContain('text-accent-500')
  })

  const nameParts = (wrapper: VueWrapper): readonly string[] =>
    wrapper.findAll('[data-testid="mini-player"] :is(span, p)').map((part) => part.text())

  it('is named by now-playing context, title and artist in both languages', async () => {
    const i18nStore = setupTestEnv()
    stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist', isPlaying: true })
    const { wrapper } = await mountMiniPlayer()
    const button = wrapper.get('[data-testid="mini-player"]')

    expect(button.attributes('aria-label')).toBeUndefined()
    expect(button.get('span').classes()).toContain('sr-only')
    expect(nameParts(wrapper)).toEqual(['Now Playing', 'Test Track', 'Test Artist'])

    i18nStore.setLanguage('de')
    await nextTick()

    expect(button.attributes('aria-label')).toBeUndefined()
    expect(nameParts(wrapper)).toEqual(['Läuft gerade', 'Test Track', 'Test Artist'])
  })

  it('is named by the queue caption and hint alone without a current track', async () => {
    const i18nStore = setupTestEnv()
    stubPhonePlaybackShortcut({ hasQueuedTracks: true })
    const { wrapper } = await mountMiniPlayer()

    expect(wrapper.get('[data-testid="mini-player"]').attributes('aria-label')).toBeUndefined()
    expect(nameParts(wrapper)).toEqual(['Queue', 'View Full Queue'])

    i18nStore.setLanguage('de')
    await nextTick()

    expect(nameParts(wrapper)).toEqual(['Warteschlange', 'Warteschlange anzeigen'])
  })

  it.each([
    { state: 'playing', isPlaying: true, en: 'Pause', de: 'Pause' },
    { state: 'not playing', isPlaying: false, en: 'Play', de: 'Abspielen' },
  ])(
    'names the play/pause button by its action while $state in both languages',
    async ({ isPlaying, en, de }) => {
      const i18nStore = setupTestEnv()
      stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist', isPlaying })
      const { wrapper } = await mountMiniPlayer()
      const button = wrapper.get('[data-testid="mini-player-playpause"]')

      expect(button.attributes('aria-label')).toBe(en)

      i18nStore.setLanguage('de')
      await nextTick()

      expect(button.attributes('aria-label')).toBe(de)
    },
  )

  it.each([
    { state: 'playing', isPlaying: true, en: 'Now Playing', de: 'Läuft gerade' },
    { state: 'paused', isPlaying: false, en: 'Paused', de: 'Pausiert' },
  ])(
    'announces the $state state before title and artist in both languages',
    async ({ isPlaying, en, de }) => {
      const i18nStore = setupTestEnv()
      stubPhonePlaybackShortcut({ title: 'Test Track', artist: 'Test Artist', isPlaying })
      usePlaybackStore().$patch({ isPaused: !isPlaying })
      const { wrapper } = await mountMiniPlayer()

      expect(nameParts(wrapper)).toEqual([en, 'Test Track', 'Test Artist'])

      i18nStore.setLanguage('de')
      await nextTick()

      expect(nameParts(wrapper)).toEqual([de, 'Test Track', 'Test Artist'])
    },
  )

  const COVER = '[data-testid="mini-player-cover"]'
  const COVER_URL = 'http://lms.test/music/1/cover.jpg'

  const replaceTrack = (currentTrack: TrackInfo): void => {
    const store = usePlaybackStore()
    store.$patch({ currentTrack: null })
    store.$patch({ currentTrack })
  }

  it('shows the cover of the current track as a decorative image', async () => {
    stubPhonePlaybackShortcut({ title: 'Test Track', coverArtUrl: COVER_URL })
    const { wrapper } = await mountMiniPlayer()

    const cover = wrapper.get(`[data-testid="mini-player"] ${COVER}`)
    expect(cover.attributes('src')).toBe(COVER_URL)
    expect(cover.attributes('alt')).toBe('')
  })

  it.each([
    { state: 'the track has no cover url', title: 'Test Track' },
    { state: 'there is no current track', title: undefined },
  ])('shows no image when $state', async ({ title }) => {
    stubPhonePlaybackShortcut({ title, hasQueuedTracks: true })
    const { wrapper } = await mountMiniPlayer()

    expect(wrapper.find('[data-testid="mini-player"]').exists()).toBe(true)
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it.each([
    { state: 'another url', nextUrl: 'http://lms.test/music/2/cover.jpg' },
    { state: 'the same url', nextUrl: COVER_URL },
  ])('drops a failed cover and tries again for a track with $state', async ({ nextUrl }) => {
    stubPhonePlaybackShortcut({ title: 'Test Track', coverArtUrl: COVER_URL })
    const { wrapper } = await mountMiniPlayer()
    const track = { title: 'Test Track', artist: '', album: 'Test Album', url: 'track://1' }

    await wrapper.get(COVER).trigger('error')
    expect(wrapper.find(COVER).exists()).toBe(false)

    replaceTrack({ ...track, id: '1', coverArtUrl: COVER_URL })
    await nextTick()
    expect(wrapper.find(COVER).exists()).toBe(false)

    replaceTrack({ ...track, id: '2', coverArtUrl: nextUrl })
    await nextTick()
    expect(wrapper.get(COVER).attributes('src')).toBe(nextUrl)
  })

  it('keeps its accessible name when a cover is shown', async () => {
    stubPhonePlaybackShortcut({
      title: 'Test Track',
      artist: 'Test Artist',
      isPlaying: true,
      coverArtUrl: COVER_URL,
    })
    const { wrapper } = await mountMiniPlayer()
    const button = wrapper.get('[data-testid="mini-player"]')
    const cover = button.get(COVER)

    expect(button.attributes('aria-label')).toBeUndefined()
    expect(nameParts(wrapper)).toEqual(['Now Playing', 'Test Track', 'Test Artist'])
    expect(cover.attributes('alt')).toBe('')
    expect(cover.attributes('aria-label')).toBeUndefined()
    expect(cover.attributes('title')).toBeUndefined()
  })
})
