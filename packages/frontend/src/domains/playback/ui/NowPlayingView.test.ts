import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import type { Language } from '@/types/i18n'
import NowPlayingView from './NowPlayingView.vue'

vi.mock('@/app/useResponsiveLayout', async () => {
  const { ref } = await import('vue')
  return {
    useResponsiveLayout: (): object => ({
      isPhone: ref(true),
      isTablet: ref(false),
      isDesktop: ref(false),
    }),
  }
})

vi.mock('@/domains/playback/ui/NowPlayingPanel.vue', () => ({
  default: {
    name: 'NowPlayingPanel',
    template: '<div data-testid="now-playing-panel">Now playing panel</div>',
  },
}))

enableAutoUnmount(afterEach)

const mountView = async (language: Language, isPaused = false): Promise<VueWrapper> => {
  setupTestEnv().setLanguage(language)
  usePlaybackStore().$patch({
    isPlaying: !isPaused,
    isPaused,
    currentTrack: {
      id: '1',
      title: 'Believe',
      artist: 'Cher',
      album: 'Believe',
      url: 'file:///music/believe.flac',
    },
    queuePreview: [{ id: '2', title: 'Strong Enough', artist: 'Cher' }],
  })
  const router = await createTestRouter([{ path: '/now-playing', component: NowPlayingView }])
  const wrapper = mount(NowPlayingView, {
    attachTo: document.body,
    global: { plugins: [router] },
  })
  await flushPromises()
  return wrapper
}

describe('NowPlayingView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    { language: 'en', state: 'playing', isPaused: false, title: 'Now Playing' },
    { language: 'en', state: 'paused', isPaused: true, title: 'Now Playing' },
    { language: 'de', state: 'playing', isPaused: false, title: 'Wiedergabe' },
    { language: 'de', state: 'paused', isPaused: true, title: 'Wiedergabe' },
  ] as const)('is titled "$title" in $language while $state', async (testCase) => {
    const wrapper = await mountView(testCase.language, testCase.isPaused)

    expect(wrapper.get('h1').text()).toBe(testCase.title)
  })

  it('moves focus to the title on entry', async () => {
    const wrapper = await mountView('en')

    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('has no control of its own besides the back button, even with queued tracks', async () => {
    const wrapper = await mountView('en')

    expect(wrapper.findAll('button').map((button) => button.attributes('data-testid'))).toEqual([
      'page-header-back',
    ])
    expect(wrapper.find('[data-testid="now-playing-queue-shortcut"]').exists()).toBe(false)
  })
})
