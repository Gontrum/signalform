import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, nextTick } from 'vue'
import type { Router } from 'vue-router'
import { err } from '@signalform/shared'
import type { Language } from '@/types/i18n'
import { useI18nStore } from '@/app/i18nStore'
import { insertAndPlay, nextTrack } from '@/platform/api/playbackApi'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import MiniPlayer from './MiniPlayer.vue'

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return { ...(await mockPlaybackApiModule()), nextTrack: vi.fn() }
})

vi.mock('@/app/useWebSocket', () => ({
  useWebSocket: (): Record<string, unknown> => ({
    on: vi.fn(),
    subscribe: vi.fn(),
    onReconnect: vi.fn(),
  }),
}))

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): Record<string, unknown> => ({
    isPhone: computed(() => true),
    isTablet: computed(() => false),
    isDesktop: computed(() => false),
  }),
}))

const NEXT_ERROR = {
  en: 'Next: server not responding',
  de: 'Weiter: Server antwortet nicht',
} as const
const PLAY_ERROR = {
  en: 'Play: server not responding',
  de: 'Abspielen: Server antwortet nicht',
} as const

const serverTimeout = err({
  type: 'SERVER_ERROR' as const,
  status: 503,
  message: 'Music server did not respond in time. Please try again.',
})

const track = {
  id: '1',
  title: 'Test Track',
  artist: 'Test Artist',
  album: 'Test Album',
  url: 'track://1',
}

const ERROR = '[data-testid="mini-player-error"]'
const ARTIST = '[data-testid="mini-player-artist"]'
const TITLE = '[data-testid="mini-player-title"]'
const ALERT = '[data-testid="mini-player-bar"] [role="alert"]'

const mountMiniPlayer = async (
  state: 'track' | 'queue-only',
  language: Language = 'en',
): Promise<{ readonly wrapper: VueWrapper; readonly router: Router }> => {
  useI18nStore().setLanguage(language)
  const router = await createTestRouter([
    { path: '/', component: { template: '<div />' } },
    { path: '/now-playing', name: 'now-playing', component: { template: '<div />' } },
  ])
  const wrapper = mount(MiniPlayer, { global: { plugins: [router] } })
  await flushPromises()
  usePlaybackStore().$patch({
    currentTrack: state === 'track' ? track : null,
    isPlaying: state === 'track',
    queuePreview: [{ id: '2', title: 'Next Track', artist: 'Next Artist' }],
  })
  await nextTick()
  return { wrapper, router }
}

const failSkip = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="mini-player-next"]').trigger('click')
  await flushPromises()
}

describe('MiniPlayer playback error', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(nextTrack).mockResolvedValue(serverTimeout)
    vi.mocked(insertAndPlay).mockResolvedValue(serverTimeout)
  })

  afterEach(() => {
    usePlaybackStore().clearError()
  })

  it.each([{ language: 'en' }, { language: 'de' }] as const)(
    'replaces the artist with the error until it clears ($language)',
    async ({ language }) => {
      const { wrapper } = await mountMiniPlayer('track', language)
      expect(wrapper.find(ERROR).exists()).toBe(false)
      expect(wrapper.get(ARTIST).text()).toBe('Test Artist')

      await failSkip(wrapper)

      expect(wrapper.get(ERROR).text()).toBe(NEXT_ERROR[language])
      expect(wrapper.find(ARTIST).exists()).toBe(false)
      expect(wrapper.get(TITLE).text()).toBe('Test Track')
      expect(wrapper.findAll('button')).toHaveLength(3)

      usePlaybackStore().clearError()
      await nextTick()

      expect(wrapper.find(ERROR).exists()).toBe(false)
      expect(wrapper.get(ARTIST).text()).toBe('Test Artist')
    },
  )

  it.each([
    { language: 'en', title: 'Queue', hint: 'View Full Queue' },
    { language: 'de', title: 'Warteschlange', hint: 'Warteschlange anzeigen' },
  ] as const)(
    'replaces the queue hint while only queued tracks exist ($language)',
    async ({ language, title, hint }) => {
      const { wrapper } = await mountMiniPlayer('queue-only', language)
      expect(wrapper.get(ARTIST).text()).toBe(hint)

      await usePlaybackStore().play(track)
      await nextTick()

      expect(wrapper.get(TITLE).text()).toBe(title)
      expect(wrapper.get(ERROR).text()).toBe(PLAY_ERROR[language])
      expect(wrapper.find(ARTIST).exists()).toBe(false)

      usePlaybackStore().clearError()
      await nextTick()

      expect(wrapper.get(ARTIST).text()).toBe(hint)
    },
  )

  it('announces the full error in an alert region that outlives it and sits outside every button', async () => {
    const { wrapper } = await mountMiniPlayer('track')
    const region = wrapper.get(ALERT)
    expect(region.text()).toBe('')
    expect(region.classes()).toContain('sr-only')
    expect(region.element.closest('button')).toBeNull()

    await failSkip(wrapper)

    expect(wrapper.get(ALERT).element).toBe(region.element)
    expect(region.text()).toBe(NEXT_ERROR.en)
    expect(wrapper.find('button [role="alert"], button [aria-live]').exists()).toBe(false)

    usePlaybackStore().clearError()
    await nextTick()

    expect(wrapper.get(ALERT).element).toBe(region.element)
    expect(region.text()).toBe('')
  })

  it('still opens Now Playing when tapped', async () => {
    const { wrapper, router } = await mountMiniPlayer('track')
    await failSkip(wrapper)
    expect(router.currentRoute.value.path).toBe('/')

    await wrapper.get(ERROR).trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/now-playing')
  })

  it('keeps the error on one truncated line', async () => {
    const { wrapper } = await mountMiniPlayer('track')
    await failSkip(wrapper)

    expect(wrapper.get(ERROR).classes()).toEqual(
      expect.arrayContaining(['truncate', 'text-xs', 'text-error-content']),
    )
  })
})
