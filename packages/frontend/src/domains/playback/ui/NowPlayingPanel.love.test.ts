import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import type { DOMWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import NowPlayingPanel from '@/domains/playback/ui/NowPlayingPanel.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import { __resetWebSocketForTests } from '@/app/useWebSocket'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'

const isLoved = ref(false)

vi.mock('@/domains/playback/shell/useLoveTrack', () => ({
  useLoveTrack: (): Record<string, unknown> => ({
    canLove: ref(true),
    isLoved,
    isLoving: ref(false),
    toggleLove: vi.fn().mockResolvedValue(undefined),
  }),
}))

vi.mock('@/platform/api/playbackApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    setVolume: vi.fn().mockResolvedValue(ok(undefined)),
    getVolume: vi.fn().mockResolvedValue(ok(50)),
    getPlaybackStatus: vi
      .fn()
      .mockResolvedValue(
        ok({ status: 'stopped', currentTime: 0, currentTrack: null, queuePreview: [] }),
      ),
  }
})

vi.mock('@/domains/playback/shell/useSleepTimer', () => ({
  useSleepTimer: (): Record<string, unknown> => ({
    remainingSeconds: ref(0),
    isActive: ref(false),
    refresh: vi.fn().mockResolvedValue(undefined),
    setTimer: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
  }),
}))

const mountLoveButton = async (): Promise<DOMWrapper<Element>> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(NowPlayingPanel, { global: { plugins: [router] } })
  await flushPromises()
  usePlaybackStore().$patch({
    currentTrack: {
      id: '1',
      title: 'Breathe',
      artist: 'Pink Floyd',
      album: 'Dark Side of the Moon',
      url: 'file:///music/breathe.flac',
    },
  })
  await nextTick()
  return wrapper.find('[data-testid="love-button"]')
}

const restingTextColours = (button: DOMWrapper<Element>): readonly string[] =>
  button.classes().filter((name) => name === 'text-error' || name === 'text-text-faint')

describe('NowPlayingPanel — love button colour', () => {
  beforeEach(() => {
    setupTestEnv()
    __resetWebSocketForTests()
    isLoved.value = false
  })

  it('carries exactly one resting text colour in each state', async () => {
    const button = await mountLoveButton()
    expect(restingTextColours(button)).toEqual(['text-text-faint'])

    isLoved.value = true
    await nextTick()
    expect(restingTextColours(button)).toEqual(['text-error'])

    isLoved.value = false
    await nextTick()
    expect(restingTextColours(button)).toEqual(['text-text-faint'])
  })
})
