import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok, type Result } from '@signalform/shared'
import { useToastStore } from '@/app/toastStore'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import type { Language } from '@/types/i18n'

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}))

vi.mock('@/platform/api/usersApi', () => ({
  getUsers: vi.fn(),
  createUser: vi.fn(),
  renameUser: vi.fn(),
  deleteUser: vi.fn(),
  setUserListenBrainz: vi.fn(),
}))

vi.mock('@/platform/api/setupApi', () => ({
  discoverServers: vi.fn(),
  getPlayers: vi.fn(),
}))

import SettingsView from './SettingsView.vue'
import {
  getConfig,
  updateConfig,
  type ConfigApiError,
  type MaskedConfig,
} from '@/platform/api/configApi'
import { getUsers } from '@/platform/api/usersApi'

type SaveResult = Result<MaskedConfig, ConfigApiError>

const config: MaskedConfig = {
  lmsHost: '192.168.1.100',
  lmsPort: 9000,
  playerId: 'aa:bb:cc:dd:ee:ff',
  hasFanartKey: false,
  hasDiscogsToken: false,
  hasListenBrainzToken: true,
  isConfigured: true,
  language: 'en',
  personalRadioEnabled: true,
  scrobblingEnabled: true,
  personalRadioDiscovery: 30,
}

const saved: SaveResult = ok(config)
const failed: SaveResult = err({ type: 'SERVER_ERROR', status: 503, message: 'HTTP 503' })

const mountView = async (
  overrides: Partial<MaskedConfig> = {},
  language: Language = 'en',
): Promise<VueWrapper> => {
  setupTestEnv().setLanguage(language)
  vi.mocked(getConfig).mockResolvedValue(ok({ ...config, ...overrides, language }))
  const router = await createTestRouter(
    [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/setup', name: 'setup', component: { template: '<div />' } },
    ],
    '/settings',
  )
  const wrapper = mount(SettingsView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

type Resolve = (result: SaveResult) => void
type HeldSaves = { readonly sent: () => readonly Resolve[] }

const holdSaves = (): HeldSaves => {
  let resolvers: readonly Resolve[] = []
  vi.mocked(updateConfig).mockImplementation(
    async () =>
      await new Promise<SaveResult>((resolve) => {
        resolvers = [...resolvers, resolve]
      }),
  )
  return { sent: () => resolvers }
}

const answer = async (saves: HeldSaves, index: number, result: SaveResult): Promise<void> => {
  const resolve = saves.sent()[index]
  expect(resolve, `save ${String(index)} was sent`).toBeDefined()
  resolve?.(result)
  await flushPromises()
}

const switchState = (wrapper: VueWrapper, testId: string): string | undefined =>
  wrapper.get(`[data-testid="${testId}"]`).attributes('aria-checked')

const toggle = async (wrapper: VueWrapper, testId: string): Promise<void> => {
  await wrapper.get(`[data-testid="${testId}"]`).trigger('click')
}

const sliderValue = (wrapper: VueWrapper): string =>
  wrapper.get<HTMLInputElement>('[data-testid="discovery-slider"]').element.value

const moveSlider = async (wrapper: VueWrapper, value: number): Promise<void> => {
  await wrapper.get('[data-testid="discovery-slider"]').setValue(String(value))
}

const switches = [
  {
    testId: 'personal-radio-toggle',
    field: 'personalRadioEnabled',
    en: 'Personal Radio: not saved',
    de: 'Persönliches Radio: nicht gespeichert',
  },
  {
    testId: 'scrobbling-toggle',
    field: 'scrobblingEnabled',
    en: 'Scrobbling: not saved',
    de: 'Scrobbling: nicht gespeichert',
  },
] as const

const languages = ['en', 'de'] as const

describe('SettingsView – settings that save at once', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getUsers).mockResolvedValue(ok({ users: [] }))
  })

  describe.each(switches)('$testId', ({ testId, field, ...messages }) => {
    it.each(languages)(
      'goes back and shows an error toast in %s when saving fails',
      async (lang) => {
        const saves = holdSaves()
        const wrapper = await mountView({}, lang)

        await toggle(wrapper, testId)
        expect(switchState(wrapper, testId)).toBe('false')
        await answer(saves, 0, failed)

        expect(switchState(wrapper, testId)).toBe('true')
        expect(useToastStore().current).toEqual({
          id: 1,
          message: messages[lang],
          variant: 'error',
        })
      },
    )

    it('keeps the new value without a toast when saving succeeds', async () => {
      const saves = holdSaves()
      const wrapper = await mountView()

      await toggle(wrapper, testId)
      await answer(saves, 0, saved)

      expect(updateConfig).toHaveBeenCalledExactlyOnceWith({ [field]: false })
      expect(switchState(wrapper, testId)).toBe('false')
      expect(useToastStore().current).toBeUndefined()
    })
  })

  describe('discovery-slider', () => {
    it.each([
      ['en', 'Comfort ↔ Discovery: not saved'],
      ['de', 'Komfort ↔ Entdeckung: nicht gespeichert'],
    ] as const)('jumps back and shows an error toast in %s', async (lang, message) => {
      const saves = holdSaves()
      const wrapper = await mountView({}, lang)

      await moveSlider(wrapper, 70)
      expect(sliderValue(wrapper)).toBe('70')
      await answer(saves, 0, failed)

      expect(sliderValue(wrapper)).toBe('30')
      expect(useToastStore().current).toEqual({ id: 1, message, variant: 'error' })
    })

    it('keeps the new value without a toast when saving succeeds', async () => {
      const saves = holdSaves()
      const wrapper = await mountView()

      await moveSlider(wrapper, 70)
      await answer(saves, 0, saved)

      expect(updateConfig).toHaveBeenCalledExactlyOnceWith({ personalRadioDiscovery: 70 })
      expect(sliderValue(wrapper)).toBe('70')
      expect(useToastStore().current).toBeUndefined()
    })
  })

  it('an older failure does not undo a newer change that succeeds', async () => {
    const saves = holdSaves()
    const wrapper = await mountView()

    await moveSlider(wrapper, 60)
    await moveSlider(wrapper, 90)
    await answer(saves, 0, failed)
    expect(sliderValue(wrapper)).toBe('90')
    await answer(saves, 1, saved)

    expect(sliderValue(wrapper)).toBe('90')
    expect(useToastStore().current).toBeUndefined()
    expect(vi.mocked(updateConfig).mock.calls).toEqual([
      [{ personalRadioDiscovery: 60 }],
      [{ personalRadioDiscovery: 90 }],
    ])
  })

  it('after two failures shows the last confirmed value, not the one in between', async () => {
    const saves = holdSaves()
    const wrapper = await mountView()

    await moveSlider(wrapper, 60)
    await moveSlider(wrapper, 90)
    await answer(saves, 0, failed)
    await answer(saves, 1, failed)

    expect(sliderValue(wrapper)).toBe('30')
    expect(useToastStore().current?.id).toBe(1)
  })

  it('goes back to the first of two changes when only the second fails', async () => {
    const saves = holdSaves()
    const wrapper = await mountView()

    await moveSlider(wrapper, 60)
    await moveSlider(wrapper, 90)
    await answer(saves, 0, saved)
    await answer(saves, 1, failed)

    expect(sliderValue(wrapper)).toBe('60')
  })

  it('sends one request at a time and skips values that were already replaced', async () => {
    const saves = holdSaves()
    const wrapper = await mountView()

    await moveSlider(wrapper, 60)
    await moveSlider(wrapper, 75)
    await moveSlider(wrapper, 90)
    expect(updateConfig).toHaveBeenCalledTimes(1)
    await answer(saves, 0, saved)
    await answer(saves, 1, saved)

    expect(vi.mocked(updateConfig).mock.calls).toEqual([
      [{ personalRadioDiscovery: 60 }],
      [{ personalRadioDiscovery: 90 }],
    ])
  })

  it('saves again after a failure', async () => {
    const saves = holdSaves()
    const wrapper = await mountView()

    await moveSlider(wrapper, 60)
    await answer(saves, 0, failed)
    await moveSlider(wrapper, 80)
    await answer(saves, 1, saved)

    expect(sliderValue(wrapper)).toBe('80')
    expect(updateConfig).toHaveBeenLastCalledWith({ personalRadioDiscovery: 80 })
  })

  it('hides the discovery slider again when switching personal radio on fails', async () => {
    const saves = holdSaves()
    const wrapper = await mountView({ personalRadioEnabled: false })

    await toggle(wrapper, 'personal-radio-toggle')
    expect(wrapper.find('[data-testid="discovery-slider-section"]').exists()).toBe(true)
    await answer(saves, 0, failed)

    expect(wrapper.find('[data-testid="discovery-slider-section"]').exists()).toBe(false)
  })
})
