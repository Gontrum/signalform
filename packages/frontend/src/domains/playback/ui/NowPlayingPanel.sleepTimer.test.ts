import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import NowPlayingPanel from './NowPlayingPanel.vue'
import { usePlaybackStore } from '../shell/usePlaybackStore'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return await mockPlaybackApiModule()
})

vi.mock('@/platform/api/sleepTimerApi', () => ({
  getSleepTimer: vi.fn(),
  setSleepTimer: vi.fn(),
}))

import { getSleepTimer } from '@/platform/api/sleepTimerApi'

const sleepButtonClasses = async (remainingSeconds: number): Promise<readonly string[]> => {
  setupTestEnv()
  vi.mocked(getSleepTimer).mockResolvedValue(ok(remainingSeconds))
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(NowPlayingPanel, { global: { plugins: [router] } })
  await usePlaybackStore().play({
    id: '1',
    title: 'Breathe',
    artist: 'Pink Floyd',
    album: 'Dark Side of the Moon',
    url: 'file:///music/breathe.flac',
    source: 'local',
  })
  await flushPromises()
  return wrapper.get('[data-testid="sleep-timer-button"]').classes()
}

describe('NowPlayingPanel — sleep timer button colour', () => {
  it('carries only the accent colour while a timer runs', async () => {
    const classes = await sleepButtonClasses(1800)

    expect(classes).toContain('text-accent-strong')
    expect(classes).not.toContain('text-text-faint')
  })

  it('carries only the muted colour while no timer runs', async () => {
    const classes = await sleepButtonClasses(0)

    expect(classes).toContain('text-text-faint')
    expect(classes).not.toContain('text-accent-strong')
  })
})
