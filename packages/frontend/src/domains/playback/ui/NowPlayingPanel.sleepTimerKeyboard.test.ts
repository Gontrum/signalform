import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { enableAutoUnmount, mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import NowPlayingPanel from './NowPlayingPanel.vue'
import { usePlaybackStore } from '../shell/usePlaybackStore'
import { getSleepTimer } from '@/platform/api/sleepTimerApi'
import { setupTestEnv, createTestRouter } from '@/test-utils'

enableAutoUnmount(afterEach)

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return await mockPlaybackApiModule()
})

vi.mock('@/platform/api/sleepTimerApi', () => ({
  getSleepTimer: vi.fn(),
  setSleepTimer: vi.fn(),
}))

const focusedId = (): string | null | undefined =>
  document.activeElement?.getAttribute('data-testid')

const press = async (key: string): Promise<void> => {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  )
  await flushPromises()
}

const mountWithOpenMenu = async (): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(NowPlayingPanel, {
    attachTo: document.body,
    global: { plugins: [router] },
  })
  await usePlaybackStore().play({
    id: '1',
    title: 'Breathe',
    artist: 'Pink Floyd',
    album: 'Dark Side of the Moon',
    url: 'file:///music/breathe.flac',
    source: 'local',
  })
  await flushPromises()
  await wrapper.get('[data-testid="sleep-timer-button"]').trigger('click')
  await flushPromises()
  return wrapper
}

describe('NowPlayingPanel — sleep timer menu keyboard', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(getSleepTimer).mockResolvedValue(ok(0))
  })

  it('focuses the first entry and moves to the second on ArrowDown', async () => {
    await mountWithOpenMenu()
    expect(focusedId()).toBe('sleep-timer-preset-15')

    await press('ArrowDown')

    expect(focusedId()).toBe('sleep-timer-preset-30')
  })

  it('returns the focus to the trigger although the click never focused it', async () => {
    const wrapper = await mountWithOpenMenu()

    await press('Escape')

    expect(wrapper.find('[data-testid="sleep-timer-menu"]').exists()).toBe(false)
    expect(focusedId()).toBe('sleep-timer-button')
  })
})
