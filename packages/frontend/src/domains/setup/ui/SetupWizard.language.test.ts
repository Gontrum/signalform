import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import type { Language } from '@/types/i18n'
import SetupWizardView from '@/domains/setup/ui/SetupWizardView.vue'
import { discoverServers, getPlayers } from '@/platform/api/setupApi'
import { updateConfig } from '@/platform/api/configApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'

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

const completeWizard = async (language: Language, finishButton: string): Promise<void> => {
  setupTestEnv().setLanguage(language)
  const router = await createTestRouter([
    { path: '/setup', name: 'setup', component: SetupWizardView },
  ])
  const wrapper = mount(SetupWizardView, { global: { plugins: [router] } })
  await wrapper.find('[data-testid="manual-host-input"]').setValue('192.168.1.100')
  await wrapper.find('[data-testid="proceed-to-player-button"]').trigger('click')
  await flushPromises()
  await wrapper.find('[data-testid="player-item"]').trigger('click')
  await wrapper.find('[data-testid="proceed-to-keys-button"]').trigger('click')
  await wrapper.find(`[data-testid="${finishButton}"]`).trigger('click')
  await flushPromises()
}

describe('SetupWizard — saved language', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(discoverServers).mockResolvedValue(ok([]))
    vi.mocked(getPlayers).mockResolvedValue(ok([PLAYER]))
    vi.mocked(updateConfig).mockResolvedValue(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: PLAYER.id,
        hasFanartKey: false,
        hasDiscogsToken: false,
        hasListenBrainzToken: false,
        isConfigured: true,
        language: 'en',
      }),
    )
  })

  it.each([
    ['de', 'save-button'],
    ['en', 'save-button'],
    ['de', 'skip-keys-button'],
    ['en', 'skip-keys-button'],
  ] as const)('saves the current language %s via %s', async (language, finishButton) => {
    await completeWizard(language, finishButton)

    expect(vi.mocked(updateConfig).mock.calls).toEqual([
      [{ lmsHost: '192.168.1.100', lmsPort: 9000, playerId: PLAYER.id, language }],
    ])
  })
})
