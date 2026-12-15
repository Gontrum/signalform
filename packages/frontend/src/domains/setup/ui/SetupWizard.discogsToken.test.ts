import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import type { VueWrapper } from '@vue/test-utils'
import type { Language } from '@/types/i18n'
import SetupWizard from '@/domains/setup/ui/SetupWizardView.vue'
import { setupTestEnv } from '@/test-utils'

vi.mock('@/platform/api/setupApi', () => ({
  discoverServers: vi.fn(),
  getPlayers: vi.fn(),
}))

vi.mock('@/platform/api/configApi', () => ({
  updateConfig: vi.fn(),
}))

const PLAYER = {
  id: 'aa:bb:cc:dd:ee:ff',
  name: 'Living Room',
  model: 'squeezelite',
  connected: true,
}

const mountKeysStep = async (language: Language = 'en'): Promise<VueWrapper> => {
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/setup', name: 'setup', component: SetupWizard },
      { path: '/', name: 'home', component: { template: '<div />' } },
    ],
  })
  await router.push('/setup')
  await router.isReady()

  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)

  const wrapper = mount(SetupWizard, { global: { plugins: [router] } })
  await wrapper.find('[data-testid="manual-host-input"]').setValue('192.168.1.100')
  await wrapper.find('[data-testid="proceed-to-player-button"]').trigger('click')
  await flushPromises()
  await wrapper.find('[data-testid="player-item"]').trigger('click')
  await wrapper.find('[data-testid="proceed-to-keys-button"]').trigger('click')
  await nextTick()
  return wrapper
}

const savedPayload = async (): Promise<unknown> => {
  const { updateConfig } = await import('@/platform/api/configApi')
  return vi.mocked(updateConfig).mock.calls[0]?.[0]
}

describe('SetupWizard — Discogs token', () => {
  beforeEach(async () => {
    vi.clearAllMocks()

    const { discoverServers, getPlayers } = await import('@/platform/api/setupApi')
    vi.mocked(discoverServers).mockResolvedValue({ ok: true, value: [] })
    vi.mocked(getPlayers).mockResolvedValue({ ok: true, value: [PLAYER] })

    const { updateConfig } = await import('@/platform/api/configApi')
    vi.mocked(updateConfig).mockResolvedValue({
      ok: true,
      value: {
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: PLAYER.id,
        hasFanartKey: false,
        hasDiscogsToken: true,
        hasListenBrainzToken: false,
        isConfigured: true,
        language: 'en',
      },
    })
  })

  it('renders the token field with a link to the discogs developer settings', async () => {
    const wrapper = await mountKeysStep()

    const input = wrapper.find('[data-testid="discogs-token-input"]')
    expect(input.exists()).toBe(true)
    expect(input.attributes('type')).toBe('text')
    expect(input.classes()).toContain('text-base')
    expect(
      wrapper.find('a[href="https://www.discogs.com/settings/developers"]').attributes('target'),
    ).toBe('_blank')
  })

  it('sends the typed token in the save payload', async () => {
    const wrapper = await mountKeysStep()
    await wrapper.find('[data-testid="discogs-token-input"]').setValue('my-discogs-token')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await flushPromises()

    expect(await savedPayload()).toEqual({
      lmsHost: '192.168.1.100',
      lmsPort: 9000,
      playerId: PLAYER.id,
      language: 'en',
      discogsToken: 'my-discogs-token',
    })
    expect(wrapper.find('[data-testid="step-done"]').exists()).toBe(true)
  })

  it('sends both keys when fanart and discogs are filled in', async () => {
    const wrapper = await mountKeysStep()
    await wrapper.find('[data-testid="fanart-key-input"]').setValue('my-fanart-key')
    await wrapper.find('[data-testid="discogs-token-input"]').setValue('my-discogs-token')
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await flushPromises()

    expect(await savedPayload()).toEqual({
      lmsHost: '192.168.1.100',
      lmsPort: 9000,
      playerId: PLAYER.id,
      language: 'en',
      fanartApiKey: 'my-fanart-key',
      discogsToken: 'my-discogs-token',
    })
  })

  it('omits the token from the payload when the field is empty', async () => {
    const wrapper = await mountKeysStep()
    await wrapper.find('[data-testid="save-button"]').trigger('click')
    await flushPromises()

    expect(await savedPayload()).not.toHaveProperty('discogsToken')
  })

  it('omits a typed token when the API keys are skipped', async () => {
    const wrapper = await mountKeysStep()
    await wrapper.find('[data-testid="fanart-key-input"]').setValue('my-fanart-key')
    await wrapper.find('[data-testid="discogs-token-input"]').setValue('my-discogs-token')
    await wrapper.find('[data-testid="skip-keys-button"]').trigger('click')
    await flushPromises()

    expect(await savedPayload()).toEqual({
      lmsHost: '192.168.1.100',
      lmsPort: 9000,
      playerId: PLAYER.id,
      language: 'en',
    })
  })

  it('labels the token field in English', async () => {
    const wrapper = await mountKeysStep('en')

    expect(wrapper.find('label[for="setup-discogs-token"]').text()).toBe('Discogs Token')
    expect(wrapper.find('[data-testid="discogs-token-input"]').attributes('placeholder')).toBe(
      'Optional — enables browsing albums by tag',
    )
  })

  it('labels the token field in German', async () => {
    const wrapper = await mountKeysStep('de')

    expect(wrapper.find('label[for="setup-discogs-token"]').text()).toBe('Discogs-Token')
    expect(wrapper.find('[data-testid="discogs-token-input"]').attributes('placeholder')).toBe(
      'Optional — aktiviert das Stöbern in Alben nach Tag',
    )
  })
})
