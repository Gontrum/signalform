import { describe, it, expect, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import NowPlayingPanel from './NowPlayingPanel.vue'

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return await mockPlaybackApiModule()
})

type PanelState = Partial<ReturnType<typeof usePlaybackStore>['$state']>

const ERROR = 'Could not pause playback'
const BANNER = '[data-testid="playback-error"]'
const SOURCE_INFO = '[data-testid="source-info"]'

const WITH_TRACK: PanelState = {
  currentTrack: {
    id: '1',
    title: 'Breathe',
    artist: 'Pink Floyd',
    album: 'Dark Side of the Moon',
    url: 'file:///music/breathe.flac',
    source: 'local',
  },
  queuePreview: [{ id: '2', title: 'Time', artist: 'Pink Floyd' }],
  isPlaying: true,
}
const WITHOUT_TRACK: PanelState = { currentTrack: null }

const mountPanel = async (state: PanelState): Promise<VueWrapper> => {
  setupTestEnv()
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }], '/')
  const wrapper = mount(NowPlayingPanel, { global: { plugins: [router] } })
  await flushPromises()
  usePlaybackStore().$patch({ error: ERROR, ...state })
  await nextTick()
  return wrapper
}

const orderOf = (
  wrapper: VueWrapper,
  selectors: readonly string[],
): ReadonlyArray<string | undefined> =>
  wrapper
    .findAll(selectors.join(', '))
    .map(({ element }) => selectors.find((selector) => element.matches(selector)))

describe('NowPlayingPanel: playback error', () => {
  it('takes the place of the source info above the progress bar', async () => {
    const wrapper = await mountPanel(WITH_TRACK)
    const expected = [
      '[data-testid="track-album"]',
      BANNER,
      '.progress-container',
      '[data-testid="playback-controls"]',
    ]

    expect(orderOf(wrapper, [...expected, SOURCE_INFO])).toEqual(expected)
  })

  it('appears in the same place for a track without source info', async () => {
    const wrapper = await mountPanel({
      ...WITH_TRACK,
      currentTrack: { id: '1', title: 'Breathe', artist: 'Pink Floyd', album: 'Dark', url: 'x' },
    })
    const expected = ['[data-testid="track-album"]', BANNER, '.progress-container']

    expect(orderOf(wrapper, expected)).toEqual(expected)

    await wrapper.get(`${BANNER} button`).trigger('click')
    expect(wrapper.find(SOURCE_INFO).exists()).toBe(false)
  })

  it.each([
    {
      name: 'the error clears',
      clear: async (): Promise<void> => {
        usePlaybackStore().$patch({ error: null })
        await nextTick()
      },
    },
    {
      name: 'it is dismissed',
      clear: async (wrapper: VueWrapper): Promise<void> => {
        await wrapper.get(`${BANNER} button`).trigger('click')
      },
    },
  ])('gives the place back to the source info once $name', async ({ clear }) => {
    const wrapper = await mountPanel(WITH_TRACK)
    expect(wrapper.find(SOURCE_INFO).exists()).toBe(false)

    await clear(wrapper)

    const expected = ['[data-testid="track-album"]', SOURCE_INFO, '.progress-container']
    expect(orderOf(wrapper, [...expected, BANNER])).toEqual(expected)
  })

  it('follows the empty state when there is no current track', async () => {
    const wrapper = await mountPanel(WITHOUT_TRACK)
    const expected = ['[data-testid="empty-state"]', BANNER]

    expect(orderOf(wrapper, expected)).toEqual(expected)
    expect(wrapper.find('.progress-container').exists()).toBe(false)
  })

  it.each([
    { name: 'with a track', state: WITH_TRACK },
    { name: 'without a track', state: WITHOUT_TRACK },
  ])('shows exactly one dismissible alert $name', async ({ state }) => {
    const wrapper = await mountPanel(state)

    const banners = wrapper.findAll(BANNER)
    expect(banners).toHaveLength(1)
    expect(banners[0]?.attributes('role')).toBe('alert')
    expect(banners[0]?.get('p').text()).toBe(ERROR)

    await wrapper.get(`${BANNER} button`).trigger('click')

    expect(wrapper.find(BANNER).exists()).toBe(false)
    expect(usePlaybackStore().error).toBeNull()
  })

  it('leaves the connection banners below the queue preview', async () => {
    const wrapper = await mountPanel({
      ...WITH_TRACK,
      isLmsDisconnected: true,
      isPlayerDisconnected: true,
      connectionState: 'disconnected',
    })
    const expected = [
      BANNER,
      '[data-testid="queue-preview"]',
      '[data-testid="lms-error-banner"]',
      '[data-testid="transport-error-banner"]',
      '[data-testid="player-error-banner"]',
    ]

    expect(orderOf(wrapper, expected)).toEqual(expected)
  })
})
