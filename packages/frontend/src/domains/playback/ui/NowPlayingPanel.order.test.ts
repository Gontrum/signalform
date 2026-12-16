import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import type { Router } from 'vue-router'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { useI18nStore } from '@/app/i18nStore'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import type { Language } from '@/types/i18n'
import NowPlayingPanel from './NowPlayingPanel.vue'

const canLove = ref(true)

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return await mockPlaybackApiModule()
})

vi.mock('@/domains/playback/shell/useLoveTrack', () => ({
  useLoveTrack: (): object => ({
    canLove,
    isLoved: ref(false),
    isLoving: ref(false),
    toggleLove: vi.fn(),
  }),
}))

vi.mock('@/domains/playback/shell/useSleepTimer', () => ({
  useSleepTimer: (): object => ({
    remainingSeconds: ref(0),
    isActive: ref(false),
    refresh: vi.fn(),
    setTimer: vi.fn(),
    cancel: vi.fn(),
  }),
}))

type PanelState = Partial<ReturnType<typeof usePlaybackStore>['$state']>

const currentTrack = {
  id: '1',
  title: 'Breathe',
  artist: 'Pink Floyd',
  album: 'Dark Side of the Moon',
  albumId: '42',
  url: 'file:///music/breathe.flac',
  source: 'local',
} as const

const queuePreview = [{ id: '2', title: 'Time', artist: 'Pink Floyd' }]

const PLAYING: PanelState = { currentTrack, queuePreview, isPlaying: true, isPaused: false }
const PAUSED: PanelState = { currentTrack, queuePreview, isPlaying: false, isPaused: true }

const mountPanel = async (
  state: PanelState,
  language: Language = 'en',
): Promise<{ readonly wrapper: VueWrapper; readonly router: Router }> => {
  setupTestEnv().setLanguage(language)
  const router = await createTestRouter(
    [
      { path: '/', component: { template: '<div />' } },
      { path: '/queue', name: 'queue', component: { template: '<div />' } },
    ],
    '/',
  )
  const wrapper = mount(NowPlayingPanel, { global: { plugins: [router] } })
  await flushPromises()
  usePlaybackStore().$patch(state)
  await nextTick()
  return { wrapper, router }
}

const accessibleText = (wrapper: VueWrapper, testid: string): string =>
  wrapper.get(`[data-testid="${testid}"]`).element.textContent.trim().replace(/\s+/g, ' ')

const ORDERED_PARTS = [
  '[data-testid="album-cover"]',
  '[data-testid="track-title"]',
  '[data-testid="track-artist"]',
  '[data-testid="track-album"]',
  '[data-testid="source-info"]',
  '.progress-container',
  '[data-testid="playback-controls"]',
  '.volume-control',
  '[data-testid="sleep-timer-button"]',
  '[data-testid="love-button"]',
  '[data-testid="view-full-queue"]',
  '[data-testid="queue-preview-item"]',
] as const

describe('NowPlayingPanel: order and status', () => {
  beforeEach(() => {
    canLove.value = true
  })

  it('orders cover, track, progress, transport, volume, secondary row and queue', async () => {
    const { wrapper } = await mountPanel(PLAYING)

    const order = wrapper
      .findAll(ORDERED_PARTS.join(', '))
      .map(({ element }) => ORDERED_PARTS.find((selector) => element.matches(selector)))

    expect(order).toEqual([...ORDERED_PARTS])
  })

  it.each(['track-artist', 'track-album'])(
    'caps %s at its column and truncates',
    async (testid) => {
      const { wrapper } = await mountPanel(PLAYING)
      const button = wrapper.get(`button[data-testid="${testid}"]`)

      expect(button.classes()).toEqual(
        expect.arrayContaining(['max-w-full', 'truncate', 'min-h-11']),
      )
    },
  )

  it('shows the love button beside the sleep timer only when loving is available', async () => {
    const { wrapper } = await mountPanel(PLAYING)
    const sleepTimer = wrapper.get('[data-testid="sleep-timer-button"]').element
    const row = wrapper.get('[data-testid="love-button"]').element.parentElement
    expect(row?.contains(sleepTimer)).toBe(true)

    canLove.value = false
    await nextTick()

    expect(wrapper.find('[data-testid="love-button"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sleep-timer-button"]').exists()).toBe(true)
  })

  it.each([
    { name: 'playing', state: PLAYING, language: 'en', status: 'Now Playing' },
    { name: 'paused', state: PAUSED, language: 'en', status: 'Paused' },
    { name: 'playing', state: PLAYING, language: 'de', status: 'Läuft gerade' },
    { name: 'paused', state: PAUSED, language: 'de', status: 'Pausiert' },
  ] as const)(
    'states "$status" only to screen readers while $name in $language',
    async (testCase) => {
      const { wrapper } = await mountPanel(testCase.state, testCase.language)

      const status = wrapper.get('[data-testid="playback-controls"] [role="status"]')
      expect(status.text()).toBe(testCase.status)
      expect(status.classes()).toContain('sr-only')
      expect(wrapper.text().split(testCase.status)).toHaveLength(2)
      expect(wrapper.find('[data-testid="playing-badge"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="paused-badge"]').exists()).toBe(false)
    },
  )

  it('keeps the track announcement for screen readers', async () => {
    const { wrapper } = await mountPanel(PLAYING)

    const announcement = wrapper.get('[data-testid="track-announcement"]')
    expect(announcement.text()).toBe('Now playing: Breathe by Pink Floyd')
    expect(announcement.classes()).toContain('sr-only')
    expect(announcement.attributes('aria-live')).toBe('polite')
  })
})

describe('NowPlayingPanel: Up Next heading', () => {
  it.each([
    {
      name: 'with queued tracks',
      testid: 'view-full-queue',
      state: PLAYING,
    },
    {
      name: 'with an empty queue',
      testid: 'view-full-queue',
      state: { ...PLAYING, queuePreview: [] },
    },
    {
      name: 'without a current track',
      testid: 'view-full-queue-empty-state',
      state: { queuePreview },
    },
  ])('$name it names its target in both languages and opens the queue', async (testCase) => {
    const { wrapper, router } = await mountPanel(testCase.state)
    const button = wrapper.get(`h3 > button[data-testid="${testCase.testid}"]`)

    expect(accessibleText(wrapper, testCase.testid)).toBe('Up Next View Full Queue')
    expect(button.attributes('aria-label')).toBeUndefined()
    expect(button.get('.sr-only').text()).toBe('View Full Queue')
    expect(button.get('svg').attributes('aria-hidden')).toBe('true')

    useI18nStore().setLanguage('de')
    await nextTick()
    expect(accessibleText(wrapper, testCase.testid)).toBe('Als Nächstes Warteschlange anzeigen')

    await button.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('queue')
  })
})
