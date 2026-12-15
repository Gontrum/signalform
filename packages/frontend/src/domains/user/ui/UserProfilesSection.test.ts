import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { setupTestEnv } from '@/test-utils'
import type { ApiUser } from '@/platform/api/usersApi'
import { BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import UserProfilesSection from './UserProfilesSection.vue'

vi.mock('@/platform/api/usersApi', () => ({
  getUsers: vi.fn(),
  createUser: vi.fn(),
  renameUser: vi.fn(),
  deleteUser: vi.fn(),
  setUserListenBrainz: vi.fn(),
}))

import { createUser, getUsers, renameUser, setUserListenBrainz } from '@/platform/api/usersApi'

const david: ApiUser = {
  id: 'u1',
  name: 'David',
  listenBrainzUsername: 'gontrum',
  hasListenBrainzToken: true,
}
const inna: ApiUser = { id: 'u2', name: 'Inna', hasListenBrainzToken: false }

const mountSection = async (users: readonly ApiUser[]): Promise<VueWrapper> => {
  setupTestEnv()
  vi.mocked(getUsers).mockResolvedValue(ok({ users: [...users] }))
  const wrapper = mount(UserProfilesSection)
  await flushPromises()
  return wrapper
}

const row = (wrapper: VueWrapper, index: number): DOMWrapper<Element> =>
  wrapper.findAll('[data-testid="user-row"]')[index]!

const inputValue = (scope: DOMWrapper<Element>, testId: string): string =>
  scope.find<HTMLInputElement>(`[data-testid="${testId}"]`).element.value

describe('UserProfilesSection — drafts and limits', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('caps the profile name inputs at 64 characters', async () => {
    const wrapper = await mountSection([david, inna])

    expect(row(wrapper, 0).find('[data-testid="user-name-input"]').attributes('maxlength')).toBe(
      '64',
    )
    expect(wrapper.find('[data-testid="new-user-input"]').attributes('maxlength')).toBe('64')
  })

  it("keeps another card's unsaved edits when one card is saved and the store reloads", async () => {
    const wrapper = await mountSection([david, inna])
    await row(wrapper, 1).find('[data-testid="user-name-input"]').setValue('Inna draft')
    await row(wrapper, 1).find('[data-testid="user-lb-username-input"]').setValue('inna_draft')
    await row(wrapper, 1).find('[data-testid="user-lb-token-input"]').setValue('tok-draft')

    vi.mocked(setUserListenBrainz).mockResolvedValue(ok(david))
    vi.mocked(getUsers).mockResolvedValue(ok({ users: [{ ...david }, { ...inna }] }))
    await row(wrapper, 0).find('[data-testid="user-lb-token-input"]').setValue('tok-new')
    await row(wrapper, 0).find('form').trigger('submit')
    await flushPromises()

    expect(vi.mocked(getUsers)).toHaveBeenCalledTimes(2)
    expect(inputValue(row(wrapper, 1), 'user-name-input')).toBe('Inna draft')
    expect(inputValue(row(wrapper, 1), 'user-lb-username-input')).toBe('inna_draft')
    expect(inputValue(row(wrapper, 1), 'user-lb-token-input')).toBe('tok-draft')
    expect(inputValue(row(wrapper, 0), 'user-lb-token-input')).toBe('')
  })

  it("resets a card's draft when its own saved values change", async () => {
    const wrapper = await mountSection([david, inna])
    vi.mocked(renameUser).mockResolvedValue(ok(undefined))
    vi.mocked(getUsers).mockResolvedValue(
      ok({ users: [{ ...david }, { ...inna, name: 'Inna G' }] }),
    )

    await row(wrapper, 1).find('[data-testid="user-name-input"]').setValue('  Inna G  ')
    await row(wrapper, 1).find('form').trigger('submit')
    await flushPromises()

    expect(inputValue(row(wrapper, 1), 'user-name-input')).toBe('Inna G')
  })
})

describe('UserProfilesSection — button styles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('styles the add button as a shared secondary button that does not shrink', async () => {
    const wrapper = await mountSection([david, inna])

    const classes = wrapper.get('[data-testid="add-user-button"]').classes()
    expect([...classes].sort()).toEqual(`${BUTTON_SECONDARY_CLASS} shrink-0`.split(' ').sort())
  })
})

describe('UserProfilesSection — error text contrast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('shows the action error in the dark error colour', async () => {
    const wrapper = await mountSection([david, inna])
    vi.mocked(createUser).mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 503, message: 'HTTP 503' }),
    )
    await wrapper.get('[data-testid="new-user-input"]').setValue('Ada')
    await wrapper.get('[data-testid="add-user-button"]').trigger('submit')
    await flushPromises()

    const classes = wrapper.get('[data-testid="user-action-error"]').classes()
    expect(classes).toContain('text-error-content')
    expect(classes).not.toContain('text-error')
  })
})
