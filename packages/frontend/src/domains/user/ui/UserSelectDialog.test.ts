import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { enableAutoUnmount, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import UserSelectDialog from '@/domains/user/ui/UserSelectDialog.vue'
import { useUserStore } from '@/domains/user/shell/useUserStore'
import { SELECTED_USER_KEY } from '@/platform/api/userHeader'
import { setupTestEnv } from '@/test-utils'
import type { ApiUser } from '@/platform/api/usersApi'

vi.mock('@/platform/api/usersApi', () => ({
  getUsers: vi.fn(),
}))

const users: readonly ApiUser[] = [
  { id: 'u1', name: 'Ada', hasListenBrainzToken: true, listenBrainzUsername: 'ada_lb' },
  { id: 'u2', name: 'Ben', hasListenBrainzToken: false },
]

enableAutoUnmount(afterEach)

describe('UserSelectDialog', () => {
  beforeEach(() => {
    setupTestEnv()
    localStorage.clear()
    vi.clearAllMocks()
  })

  const mountDialog = async (): Promise<VueWrapper> => {
    const userStore = useUserStore()
    userStore.$patch({ users: [...users] })
    const wrapper = mount(UserSelectDialog, { attachTo: document.body })
    await nextTick()
    return wrapper
  }

  it('renders a full-screen overlay with the title', async () => {
    const wrapper = await mountDialog()

    const overlay = wrapper.find('[data-testid="user-select-dialog"]')
    expect(overlay.exists()).toBe(true)
    expect(overlay.classes()).toContain('fixed')
    expect(overlay.classes()).toContain('inset-0')
    expect(wrapper.text()).toContain('Who are you?')
  })

  it('labels the dialog via aria-labelledby pointing at the visible heading', async () => {
    const wrapper = await mountDialog()

    const overlay = wrapper.find('[data-testid="user-select-dialog"]')
    const labelledBy = overlay.attributes('aria-labelledby')
    expect(labelledBy).toBeTruthy()

    const heading = wrapper.find(`#${labelledBy}`)
    expect(heading.exists()).toBe(true)
    expect(heading.element.tagName).toBe('H1')
    expect(heading.text()).toBe('Who are you?')
  })

  it('renders one button per user', async () => {
    const wrapper = await mountDialog()

    const options = wrapper.findAll('[data-testid="user-select-option"]')
    expect(options).toHaveLength(2)
    expect(options[0]!.text()).toBe('Ada')
    expect(options[1]!.text()).toBe('Ben')
  })

  it('keeps the profile list inside a bounded scroll area so many profiles fit a phone', async () => {
    const wrapper = await mountDialog()

    const list = wrapper.find('[data-testid="user-select-options"]')
    expect(list.classes()).toContain('max-h-[60vh]')
    expect(list.classes()).toContain('overflow-y-auto')
    expect(list.findAll('[data-testid="user-select-option"]')).toHaveLength(2)
  })

  it('selects and persists the clicked user', async () => {
    const wrapper = await mountDialog()
    const userStore = useUserStore()

    await wrapper.findAll('[data-testid="user-select-option"]')[1]!.trigger('click')

    expect(userStore.selectedUserId).toBe('u2')
    expect(userStore.needsSelection).toBe(false)
    expect(localStorage.getItem(SELECTED_USER_KEY)).toBe('u2')
  })

  it('shows the title in German', async () => {
    setupTestEnv().setLanguage('de')
    const wrapper = await mountDialog()

    expect(wrapper.find('#user-select-title').text()).toBe('Wer bist du?')
  })

  it('focuses the first profile and wraps Tab from the last back to the first', async () => {
    const wrapper = await mountDialog()
    const options = wrapper.findAll<HTMLButtonElement>('[data-testid="user-select-option"]')
    expect(document.activeElement).toBe(options[0]!.element)

    options[1]!.element.focus()
    await wrapper.find('[data-testid="user-select-dialog"]').trigger('keydown', { key: 'Tab' })

    expect(document.activeElement).toBe(options[0]!.element)
  })
})
