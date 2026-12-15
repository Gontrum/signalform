/**
 * SetupWizardView — heading and button copy of every step, the "online" badge
 * on a reachable player and the closing sentence that names host and player.
 *
 * Own file so SetupWizard.test.ts stays about the step machine. Every case
 * mounts in English and switches afterwards, because that is the order the app
 * runs in: the language comes from the server config and lands after the
 * wizard has been set up.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import type { Router } from 'vue-router'
import type { VueWrapper } from '@vue/test-utils'
import type { Language } from '@/types/i18n'
import SetupWizardView from '@/domains/setup/ui/SetupWizardView.vue'
import { setupTestEnv } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'

vi.mock('@/platform/api/setupApi', () => ({
  discoverServers: vi.fn(),
  getPlayers: vi.fn(),
}))

vi.mock('@/platform/api/configApi', () => ({
  updateConfig: vi.fn(),
}))

import { discoverServers, getPlayers } from '@/platform/api/setupApi'
import { updateConfig } from '@/platform/api/configApi'

const makeRouter = (): Router =>
  createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/setup', name: 'setup', component: SetupWizardView },
      { path: '/', name: 'home', component: { template: '<div />' } },
    ],
  })

const switchTo = async (language: Language): Promise<void> => {
  useI18nStore().setLanguage(language)
  await nextTick()
}

const mountAtServerStep = async (): Promise<VueWrapper> => {
  setupTestEnv()

  const router = makeRouter()
  await router.push('/setup')
  await router.isReady()

  return mount(SetupWizardView, { global: { plugins: [router] } })
}

const mountAtPlayerStep = async (): Promise<VueWrapper> => {
  const wrapper = await mountAtServerStep()
  await wrapper.find('[data-testid="manual-host-input"]').setValue('192.168.1.100')
  await wrapper.find('[data-testid="proceed-to-player-button"]').trigger('click')
  await flushPromises()
  return wrapper
}

const mountAtKeysStep = async (): Promise<VueWrapper> => {
  const wrapper = await mountAtPlayerStep()
  await wrapper.find('[data-testid="player-item"]').trigger('click')
  await wrapper.find('[data-testid="proceed-to-keys-button"]').trigger('click')
  return wrapper
}

const mountAtDoneStep = async (): Promise<VueWrapper> => {
  const wrapper = await mountAtKeysStep()
  await wrapper.find('[data-testid="skip-keys-button"]').trigger('click')
  await flushPromises()
  return wrapper
}

const textOf = (wrapper: VueWrapper, testId: string): string =>
  wrapper.find(`[data-testid="${testId}"]`).text()

const buttonTexts = (wrapper: VueWrapper, step: string): readonly string[] =>
  wrapper
    .findAll(`[data-testid="${step}"] button:not([data-testid="player-item"])`)
    .map((button) => button.text())

const elementsWithText = (wrapper: VueWrapper, text: string): readonly string[] =>
  wrapper
    .findAll('h1, p, label, button')
    .filter((element) => element.text() === text)
    .map((element) => element.attributes('data-testid') ?? element.element.tagName)

describe('SetupWizardView — player and completion text in both languages', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    vi.mocked(discoverServers).mockResolvedValue({ ok: true, value: [] })
    vi.mocked(getPlayers).mockResolvedValue({
      ok: true,
      value: [
        { id: 'aa:bb:cc:dd:ee:ff', name: 'Living Room', model: 'squeezelite', connected: true },
      ],
    })
    vi.mocked(updateConfig).mockResolvedValue({
      ok: true,
      value: {
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        language: 'en',
      },
    })
  })

  // The word reads the same in both languages — which is why a literal would
  // hide a key that only exists in `en` and renders as its own id here.
  it('badges a reachable player in both languages', async () => {
    const wrapper = await mountAtPlayerStep()
    expect(wrapper.find('[data-testid="player-online-badge"]').text()).toBe('online')

    await switchTo('de')

    expect(wrapper.find('[data-testid="player-online-badge"]').text()).toBe('online')
  })

  // One sentence, two values: German moves "verbunden" behind the player, so
  // gluing translated fragments around host and player cannot produce it.
  it('names host and player in the English closing sentence', async () => {
    const wrapper = await mountAtDoneStep()

    expect(wrapper.find('[data-testid="setup-done-message"]').text()).toBe(
      'Signalform is connected to 192.168.1.100 · Living Room.',
    )
  })

  it('reorders the closing sentence when German arrives after mount', async () => {
    const wrapper = await mountAtDoneStep()

    await switchTo('de')

    expect(wrapper.find('[data-testid="setup-done-message"]').text()).toBe(
      'Signalform ist mit 192.168.1.100 · Living Room verbunden.',
    )
  })

  it('labels the server step in both languages', async () => {
    const wrapper = await mountAtServerStep()
    expect(wrapper.find('h1').text()).toBe('Initial setup')
    expect(wrapper.find('h1 + p').text()).toBe('Use the host and port of your Lyrion Music Server.')
    expect(buttonTexts(wrapper, 'step-server')).toEqual(['Search for servers', 'Next'])

    await switchTo('de')

    expect(wrapper.find('h1').text()).toBe('Ersteinrichtung')
    expect(wrapper.find('h1 + p').text()).toBe(
      'Verwende Host und Port deines Lyrion Music Servers.',
    )
    expect(buttonTexts(wrapper, 'step-server')).toEqual(['Server suchen', 'Weiter'])
  })

  it('announces a running scan in both languages and returns to the idle text', async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof discoverServers>>>()
    vi.mocked(discoverServers).mockReturnValue(pending.promise)
    const wrapper = await mountAtServerStep()

    await wrapper.find('[data-testid="scan-button"]').trigger('click')
    expect(textOf(wrapper, 'scan-button')).toBe('Searching…')

    await switchTo('de')
    expect(textOf(wrapper, 'scan-button')).toBe('Suche…')

    pending.resolve({ ok: true, value: [] })
    await flushPromises()
    expect(textOf(wrapper, 'scan-button')).toBe('Server suchen')
  })

  it('offers exactly one "Next" on the server step', async () => {
    const wrapper = await mountAtServerStep()
    expect(elementsWithText(wrapper, 'Next')).toEqual(['proceed-to-player-button'])

    await switchTo('de')

    expect(elementsWithText(wrapper, 'Weiter')).toEqual(['proceed-to-player-button'])
  })

  it.each([
    { inputTestId: 'manual-host-input', en: 'LMS Host', de: 'LMS Host' },
    { inputTestId: 'manual-port-input', en: 'Port', de: 'Port' },
  ])('ties a visible label to $inputTestId', async ({ inputTestId, en, de }) => {
    const wrapper = await mountAtServerStep()
    const input = wrapper.find(`[data-testid="${inputTestId}"]`)
    const label = wrapper.find(`label[for="${input.attributes('id')}"]`)

    expect(input.attributes('id')).toBeTruthy()
    expect(input.attributes('aria-label')).toBeUndefined()
    expect(input.classes()).toContain('text-base')
    expect(label.text()).toBe(en)

    await switchTo('de')

    expect(label.text()).toBe(de)
  })

  it('labels the player step in both languages', async () => {
    const wrapper = await mountAtPlayerStep()
    expect(wrapper.find('h1').text()).toBe('Choose a player')
    expect(wrapper.find('h1 + p').text()).toBe('Signalform controls this player.')
    expect(buttonTexts(wrapper, 'step-player')).toEqual(['Back', 'Next'])

    await switchTo('de')

    expect(wrapper.find('h1').text()).toBe('Player wählen')
    expect(wrapper.find('h1 + p').text()).toBe('Diesen Player steuert Signalform.')
    expect(buttonTexts(wrapper, 'step-player')).toEqual(['Zurück', 'Weiter'])
  })

  it('labels the keys step in both languages', async () => {
    const wrapper = await mountAtKeysStep()
    expect(wrapper.find('h1').text()).toBe('API keys')
    expect(buttonTexts(wrapper, 'step-keys')).toEqual(['Skip for now', 'Save configuration'])

    await switchTo('de')

    expect(wrapper.find('h1').text()).toBe('API-Schlüssel')
    expect(buttonTexts(wrapper, 'step-keys')).toEqual([
      'Später einrichten',
      'Konfiguration speichern',
    ])
  })

  it('labels the done step in both languages', async () => {
    const wrapper = await mountAtDoneStep()
    expect(wrapper.find('h1').text()).toBe('All set')
    expect(buttonTexts(wrapper, 'step-done')).toEqual(['Start listening'])

    await switchTo('de')

    expect(wrapper.find('h1').text()).toBe('Fertig')
    expect(buttonTexts(wrapper, 'step-done')).toEqual(["Los geht's"])
  })
})
