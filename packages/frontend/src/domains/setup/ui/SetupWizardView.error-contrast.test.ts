import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { updateConfig } from '@/platform/api/configApi'
import { getPlayers } from '@/platform/api/setupApi'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SetupWizardView from './SetupWizardView.vue'

vi.mock('@/platform/api/setupApi', () => ({
  discoverServers: vi.fn(),
  getPlayers: vi.fn(),
}))

vi.mock('@/platform/api/configApi', () => ({
  updateConfig: vi.fn(),
}))

const serverError = { type: 'SERVER_ERROR', status: 503, message: 'HTTP 503' } as const

const click = async (wrapper: VueWrapper, testId: string): Promise<void> => {
  await wrapper.get(`[data-testid="${testId}"]`).trigger('click')
  await flushPromises()
}

const openPlayerStep = async (): Promise<VueWrapper> => {
  const router = await createTestRouter([
    { path: '/setup', name: 'setup', component: SetupWizardView },
    { path: '/', name: 'home', component: { template: '<div />' } },
  ])
  const wrapper = mount(SetupWizardView, { global: { plugins: [router] } })
  await wrapper.get('[data-testid="manual-host-input"]').setValue('192.168.1.100')
  await click(wrapper, 'proceed-to-player-button')
  return wrapper
}

const expectReadableError = (wrapper: VueWrapper, testId: string): void => {
  const classes = wrapper.get(`[data-testid="${testId}"]`).classes()
  expect(classes).toContain('text-error-content')
  expect(classes).not.toContain('text-error')
}

describe('SetupWizardView — error text contrast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
  })

  it('shows the players error in the dark error colour', async () => {
    vi.mocked(getPlayers).mockResolvedValue(err(serverError))

    expectReadableError(await openPlayerStep(), 'players-error')
  })

  it('shows the save error in the dark error colour', async () => {
    vi.mocked(getPlayers).mockResolvedValue(
      ok([{ id: 'aa:bb:cc:dd:ee:01', name: 'Kitchen', model: 'squeezelite', connected: true }]),
    )
    vi.mocked(updateConfig).mockResolvedValue(err(serverError))
    const wrapper = await openPlayerStep()
    await click(wrapper, 'player-item')
    await click(wrapper, 'proceed-to-keys-button')
    await click(wrapper, 'save-button')

    expectReadableError(wrapper, 'save-error')
  })
})
