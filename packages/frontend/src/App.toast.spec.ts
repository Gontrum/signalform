import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, nextTick } from 'vue'
import { err, ok } from '@signalform/shared'
import App from './App.vue'
import { useToastStore } from '@/app/toastStore'
import { useAddToQueueToast } from '@/domains/queue/shell/useAddToQueueToast'
import { createTestRouter, setupTestEnv } from '@/test-utils'

vi.mock('@/domains/lms/shell/useLmsHealth', () => ({
  useLmsHealth: (): unknown => ({ isLmsDown: computed(() => false) }),
}))

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return mockPlaybackApiModule()
})

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  onConfigUpdated: vi.fn(() => (): void => {}),
}))

vi.mock('@/platform/api/usersApi', () => ({
  getUsers: vi.fn().mockResolvedValue(ok({ users: [] })),
}))

vi.mock('@/platform/api/lmsWakeApi', () => ({
  wakeLms: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/platform/api/sleepTimerApi', () => ({
  getSleepTimer: vi.fn().mockResolvedValue(ok(0)),
  setSleepTimer: vi.fn().mockResolvedValue(ok(undefined)),
}))

const REGION = '[data-testid="app-content"] > [role="status"]'

const mountAppAt = async (path: string): Promise<VueWrapper> => {
  const { getConfig } = await import('@/platform/api/configApi')
  vi.mocked(getConfig).mockResolvedValue(
    err({ type: 'NETWORK_ERROR', message: 'Connection refused' }),
  )
  const router = await createTestRouter(
    ['/', '/now-playing'].map((routePath) => ({
      path: routePath,
      name: routePath === '/' ? 'home' : 'now-playing',
      component: { template: '<div />' },
    })),
    path,
  )
  const wrapper = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('App.vue — toast', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    useToastStore().dismiss()
    vi.useRealTimers()
  })

  it.each(['/', '/now-playing'])(
    'has an empty status region in app-content before any toast on %s',
    async (path) => {
      setupTestEnv()
      const wrapper = await mountAppAt(path)

      expect(wrapper.get(REGION).text()).toBe('')
      expect(wrapper.get(REGION).classes()).toContain('pointer-events-none')
      wrapper.unmount()
    },
  )

  it.each([
    { language: 'en', wasAdded: true, text: 'Added to queue' },
    { language: 'en', wasAdded: false, text: 'Could not add to queue' },
    { language: 'de', wasAdded: true, text: 'Zur Warteschlange hinzugefügt' },
    { language: 'de', wasAdded: false, text: 'Nicht zur Warteschlange hinzugefügt' },
  ] as const)('announces "$text" in the region that was already there', async (testCase) => {
    setupTestEnv().setLanguage(testCase.language)
    const wrapper = await mountAppAt('/')
    const region = wrapper.get(REGION).element

    useAddToQueueToast()(testCase.wasAdded)
    await nextTick()

    expect(wrapper.get(REGION).element).toBe(region)
    expect(wrapper.get(REGION).text()).toBe(testCase.text)
    expect(wrapper.findAll('[data-testid="toast"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="toast-error-icon"]').exists()).toBe(!testCase.wasAdded)
    wrapper.unmount()
  })

  it('inserts a new element for a repeated message, so it is announced again', async () => {
    setupTestEnv()
    const wrapper = await mountAppAt('/')
    const showAddToQueueToast = useAddToQueueToast()
    showAddToQueueToast(true)
    await nextTick()
    const first = wrapper.get('[data-testid="toast"]').element

    showAddToQueueToast(true)
    await nextTick()

    expect(wrapper.get('[data-testid="toast"]').element).not.toBe(first)
    wrapper.unmount()
  })

  it('runs the action of the toast and closes it', async () => {
    setupTestEnv()
    const wrapper = await mountAppAt('/')
    const run = vi.fn()
    useToastStore().show({ message: 'Removed', variant: 'info', action: { label: 'Undo', run } })
    await nextTick()

    await wrapper.get('[data-testid="toast-action"]').trigger('click')

    expect(run).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="toast"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps a toast with an action while it is hovered', async () => {
    setupTestEnv()
    const wrapper = await mountAppAt('/')
    vi.useFakeTimers()
    useToastStore().show({
      message: 'Removed',
      variant: 'info',
      action: { label: 'Undo', run: vi.fn() },
    })
    await nextTick()

    await wrapper.get('[data-testid="toast"]').trigger('pointerenter')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.find('[data-testid="toast"]').exists()).toBe(true)

    await wrapper.get('[data-testid="toast"]').trigger('pointerleave')
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.find('[data-testid="toast"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps a toast with an action while the action has keyboard focus', async () => {
    setupTestEnv()
    const wrapper = await mountAppAt('/')
    vi.useFakeTimers()
    useToastStore().show({
      message: 'Removed',
      variant: 'info',
      action: { label: 'Undo', run: vi.fn() },
    })
    await nextTick()

    await wrapper.get('[data-testid="toast-action"]').trigger('focusin')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.find('[data-testid="toast"]').exists()).toBe(true)

    await wrapper.get('[data-testid="toast-action"]').trigger('focusout')
    await vi.advanceTimersByTimeAsync(4999)
    expect(wrapper.find('[data-testid="toast"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.find('[data-testid="toast"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('leaves the now-playing column free except on immersive routes', async () => {
    setupTestEnv()
    const home = await mountAppAt('/')
    expect(home.get(REGION).classes()).toContain('md:right-[40%]')
    home.unmount()

    const nowPlaying = await mountAppAt('/now-playing')
    expect(nowPlaying.get(REGION).classes()).not.toContain('md:right-[40%]')
    nowPlaying.unmount()
  })
})
