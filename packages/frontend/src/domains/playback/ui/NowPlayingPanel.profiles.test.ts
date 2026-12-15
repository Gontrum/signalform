import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import { ok } from '@signalform/shared'
import NowPlayingPanel from '@/domains/playback/ui/NowPlayingPanel.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import { __resetWebSocketForTests } from '@/app/useWebSocket'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { useUserStore } from '@/domains/user/shell/useUserStore'
import type { ApiUser } from '@/platform/api/usersApi'
import type { MaskedConfig } from '@/platform/api/configApi'

const { mockGetConfig } = vi.hoisted(() => ({ mockGetConfig: vi.fn() }))

vi.mock('@/platform/api/configApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/api/configApi')>()
  return { ...actual, getConfig: mockGetConfig }
})

vi.mock('@/platform/api/loveApi', () => ({
  loveTrack: vi.fn(),
  unloveTrack: vi.fn(),
}))

vi.mock('@/platform/api/playbackApi', async () => {
  const { ok: okResult } = await import('@signalform/shared')
  return {
    insertAndPlay: vi.fn().mockResolvedValue(okResult(undefined)),
    setVolume: vi.fn().mockResolvedValue(okResult(undefined)),
    getVolume: vi.fn().mockResolvedValue(okResult(50)),
    getPlaybackStatus: vi
      .fn()
      .mockResolvedValue(
        okResult({ status: 'stopped', currentTime: 0, currentTrack: null, queuePreview: [] }),
      ),
  }
})

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): Record<string, ReturnType<typeof ref<boolean>>> => ({
    isPhone: ref(false),
    isTablet: ref(false),
    isDesktop: ref(true),
  }),
}))

vi.mock('@/domains/playback/shell/useSleepTimer', () => ({
  useSleepTimer: (): Record<string, unknown> => ({
    remainingSeconds: ref(0),
    isActive: ref(false),
    refresh: vi.fn().mockResolvedValue(undefined),
    setTimer: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
  }),
}))

const ada: ApiUser = {
  id: 'u1',
  name: 'Ada',
  listenBrainzUsername: 'ada_lb',
  hasListenBrainzToken: true,
}
const ben: ApiUser = { id: 'u2', name: 'Ben', hasListenBrainzToken: false }

const makeConfig = (hasListenBrainzToken: boolean): MaskedConfig => ({
  lmsHost: 'lms.local',
  lmsPort: 9000,
  playerId: 'aa:bb:cc:dd:ee:ff',
  hasFanartKey: false,
  hasDiscogsToken: false,
  hasListenBrainzToken,
  ...(hasListenBrainzToken ? { listenBrainzUsername: 'shared_lb' } : {}),
  isConfigured: true,
  language: 'en',
})

const mountWithProfile = async (
  globalHasToken: boolean,
  selectedUserId: string,
): Promise<VueWrapper> => {
  mockGetConfig.mockResolvedValue(ok(makeConfig(globalHasToken)))
  const userStore = useUserStore()
  userStore.$patch({ users: [ada, ben], selectedUserId: selectedUserId })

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
  return wrapper
}

describe('NowPlayingPanel — love button per profile', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    __resetWebSocketForTests()
  })

  it('hides the love button when the selected profile of two has no token although the global one has', async () => {
    const wrapper = await mountWithProfile(true, 'u2')

    expect(wrapper.find('[data-testid="love-button"]').exists()).toBe(false)
  })

  it('shows the love button when the selected profile has its own token and the global one has none', async () => {
    const wrapper = await mountWithProfile(false, 'u1')

    expect(wrapper.find('[data-testid="love-button"]').exists()).toBe(true)
  })
})
