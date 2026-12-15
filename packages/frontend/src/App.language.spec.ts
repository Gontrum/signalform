import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed } from 'vue'
import type { Router } from 'vue-router'
import { err, ok } from '@signalform/shared'
import App from './App.vue'
import { useI18nStore } from '@/app/i18nStore'
import { getConfig } from '@/platform/api/configApi'
import { createTestRouter } from '@/test-utils'
import type { Language } from '@/types/i18n'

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

const stubBrowserLanguage = (language: string): void => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
}

const stubConfig = (isConfigured: boolean, language: Language): void => {
  vi.mocked(getConfig).mockResolvedValue(
    ok({
      lmsHost: '192.168.1.100',
      lmsPort: 9000,
      playerId: 'aa:bb:cc:dd:ee:ff',
      hasFanartKey: false,
      hasDiscogsToken: false,
      hasListenBrainzToken: false,
      isConfigured,
      language,
    }),
  )
}

type MountedApp = {
  readonly wrapper: VueWrapper
  readonly router: Router
  readonly pushSpy: ReturnType<typeof vi.spyOn>
  readonly initialLanguage: Language
}

const mountAppAt = async (path: string): Promise<MountedApp> => {
  const router = await createTestRouter(
    [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/setup', name: 'setup', component: { template: '<div />' } },
    ],
    path,
  )
  const pushSpy = vi.spyOn(router, 'push')
  const initialLanguage = useI18nStore().currentLanguage
  const wrapper = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router, pushSpy, initialLanguage }
}

const expectLanguage = (language: Language): void => {
  expect(useI18nStore().currentLanguage).toBe(language)
  expect(document.documentElement.lang).toBe(language)
}

describe('App.vue — language on startup', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps the German browser language and opens setup on an unconfigured install', async () => {
    stubBrowserLanguage('de-DE')
    stubConfig(false, 'en')

    const { wrapper, router, pushSpy } = await mountAppAt('/')

    expectLanguage('de')
    expect(pushSpy.mock.calls).toEqual([[{ name: 'setup' }]])
    expect(router.currentRoute.value.name).toBe('setup')
    wrapper.unmount()
  })

  it('keeps the German browser language without pushing when setup is already open', async () => {
    stubBrowserLanguage('de-DE')
    stubConfig(false, 'en')

    const { wrapper, router, pushSpy } = await mountAppAt('/setup')

    expectLanguage('de')
    expect(pushSpy).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('setup')
    wrapper.unmount()
  })

  it.each(['/', '/setup'])(
    'applies the configured German on an English browser and stays on %s',
    async (path) => {
      stubBrowserLanguage('en-US')
      stubConfig(true, 'de')

      const { wrapper, router, pushSpy, initialLanguage } = await mountAppAt(path)

      expect(initialLanguage).toBe('en')
      expectLanguage('de')
      expect(pushSpy).not.toHaveBeenCalled()
      expect(router.currentRoute.value.path).toBe(path)
      wrapper.unmount()
    },
  )

  it('leaves language and route alone when the config request fails', async () => {
    stubBrowserLanguage('en-US')
    useI18nStore().setLanguage('de')
    vi.mocked(getConfig).mockResolvedValue(
      err({ type: 'NETWORK_ERROR', message: 'Connection refused' }),
    )

    const { wrapper, router, pushSpy } = await mountAppAt('/')

    expect(getConfig).toHaveBeenCalled()
    expectLanguage('de')
    expect(pushSpy).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('home')
    wrapper.unmount()
  })
})
