import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { err } from '@signalform/shared'
import SettingsView from './SettingsView.vue'
import { getConfig } from '@/platform/api/configApi'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}))

describe('SettingsView — page frame', () => {
  it('has a surface-coloured root', async () => {
    setupTestEnv()
    vi.mocked(getConfig).mockResolvedValue(err({ type: 'NETWORK_ERROR', message: 'offline' }))
    const router = await createTestRouter(
      [{ path: '/settings', name: 'settings', component: { template: '<div />' } }],
      '/settings',
    )
    const wrapper = mount(SettingsView, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.get('[data-testid="settings-view"]').classes()).toEqual([
      'h-full',
      'overflow-y-auto',
      'bg-surface',
    ])
  })
})
