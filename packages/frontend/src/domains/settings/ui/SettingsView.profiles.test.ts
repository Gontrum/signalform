import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount, VueWrapper, flushPromises, type DOMWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import type { Language } from '@/types/i18n'
import type { ApiUser } from '@/platform/api/usersApi'
import { SELECTED_USER_KEY } from '@/platform/api/userHeader'

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): {
    readonly isPhone: ReturnType<typeof ref<boolean>>
    readonly isTablet: ReturnType<typeof ref<boolean>>
    readonly isDesktop: ReturnType<typeof ref<boolean>>
  } => ({ isPhone: ref(false), isTablet: ref(false), isDesktop: ref(true) }),
}))

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}))

vi.mock('@/platform/api/setupApi', () => ({
  discoverServers: vi.fn(),
  getPlayers: vi.fn(),
}))

vi.mock('@/platform/api/usersApi', () => ({
  getUsers: vi.fn(),
  createUser: vi.fn(),
  renameUser: vi.fn(),
  deleteUser: vi.fn(),
  setUserListenBrainz: vi.fn(),
}))

import { getConfig } from '@/platform/api/configApi'
import {
  createUser,
  deleteUser,
  getUsers,
  renameUser,
  setUserListenBrainz,
} from '@/platform/api/usersApi'

const david: ApiUser = {
  id: 'u1',
  name: 'David',
  listenBrainzUsername: 'gontrum',
  hasListenBrainzToken: true,
}
const inna: ApiUser = { id: 'u2', name: 'Inna', hasListenBrainzToken: false }

const serverError = { type: 'SERVER_ERROR', status: 400, message: 'HTTP 400' } as const

const mountView = async (
  users: readonly ApiUser[],
  language: Language = 'en',
  activeListenerId?: string,
): Promise<VueWrapper> => {
  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)
  vi.mocked(getConfig).mockResolvedValue(
    ok({
      lmsHost: 'lms.local',
      lmsPort: 9000,
      playerId: 'aa:bb:cc:dd:ee:ff',
      hasFanartKey: false,
      hasDiscogsToken: false,
      hasListenBrainzToken: true,
      isConfigured: true,
      language,
    }),
  )
  vi.mocked(getUsers).mockResolvedValue(
    ok({ users: [...users], ...(activeListenerId === undefined ? {} : { activeListenerId }) }),
  )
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

const rows = (wrapper: VueWrapper): readonly DOMWrapper<Element>[] =>
  wrapper.findAll('[data-testid="user-row"]')

const row = (wrapper: VueWrapper, index: number): DOMWrapper<Element> => rows(wrapper)[index]!

const allSentBodies = (): readonly unknown[] =>
  [
    ...vi.mocked(createUser).mock.calls,
    ...vi.mocked(renameUser).mock.calls,
    ...vi.mocked(setUserListenBrainz).mock.calls,
  ].map((call) => call.slice(1))

describe('SettingsView — profiles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('renders one card per profile with name, ListenBrainz username and an empty token field', async () => {
    const wrapper = await mountView([david, inna])

    expect(rows(wrapper)).toHaveLength(2)
    const first = row(wrapper, 0)
    expect(first.find<HTMLInputElement>('[data-testid="user-name-input"]').element.value).toBe(
      'David',
    )
    expect(
      first.find<HTMLInputElement>('[data-testid="user-lb-username-input"]').element.value,
    ).toBe('gontrum')
    const token = first.find<HTMLInputElement>('[data-testid="user-lb-token-input"]')
    expect(token.attributes('type')).toBe('password')
    expect(token.element.value).toBe('')
    expect(token.classes()).toContain('text-base')
  })

  it('marks a stored token as set only on the profile that has one', async () => {
    const wrapper = await mountView([david, inna])

    expect(row(wrapper, 0).find('[data-testid="user-lb-token-set"]').text()).toBe('✓ token set')
    expect(row(wrapper, 1).find('[data-testid="user-lb-token-set"]').exists()).toBe(false)
    expect(row(wrapper, 0).find('[data-testid="user-lb-token-clear"]').exists()).toBe(true)
    expect(row(wrapper, 1).find('[data-testid="user-lb-token-clear"]').exists()).toBe(false)
  })

  it('shows the token-set marker in German', async () => {
    const wrapper = await mountView([david, inna], 'de')

    expect(row(wrapper, 0).find('[data-testid="user-lb-token-set"]').text()).toBe('✓ Token gesetzt')
  })

  describe('no-account hint', () => {
    it('tells a profile without own account that it is not scrobbled, in English', async () => {
      const wrapper = await mountView([david, inna])

      expect(row(wrapper, 0).find('[data-testid="user-no-listenbrainz"]').exists()).toBe(false)
      expect(row(wrapper, 1).find('[data-testid="user-no-listenbrainz"]').text()).toBe(
        'No ListenBrainz account for this profile. Plays are not scrobbled, and loves and personal radio are unavailable.',
      )
    })

    it('tells a profile without own account that it is not scrobbled, in German', async () => {
      const wrapper = await mountView([david, inna], 'de')

      expect(row(wrapper, 1).find('[data-testid="user-no-listenbrainz"]').text()).toBe(
        'Kein ListenBrainz-Account für dieses Profil. Wiedergaben werden nicht gescrobbelt, Loves und persönliches Radio sind nicht verfügbar.',
      )
    })

    it('warns a profile with a username but no token among two that it is not scrobbled, in English', async () => {
      const wrapper = await mountView([
        david,
        { id: 'u3', name: 'Cleo', listenBrainzUsername: 'cleo', hasListenBrainzToken: false },
      ])

      expect(row(wrapper, 1).find('[data-testid="user-no-listenbrainz"]').exists()).toBe(false)
      expect(row(wrapper, 1).find('[data-testid="user-no-listenbrainz-token"]').text()).toBe(
        'No ListenBrainz token for this profile. Plays are not scrobbled, and loves are unavailable.',
      )
      expect(row(wrapper, 0).find('[data-testid="user-no-listenbrainz-token"]').exists()).toBe(
        false,
      )
    })

    it('warns a single profile with a username but no token instead of pointing at the shared account, in German', async () => {
      const wrapper = await mountView(
        [{ id: 'u3', name: 'Cleo', listenBrainzUsername: 'cleo', hasListenBrainzToken: false }],
        'de',
      )

      expect(row(wrapper, 0).find('[data-testid="user-uses-global-listenbrainz"]').exists()).toBe(
        false,
      )
      expect(row(wrapper, 0).find('[data-testid="user-no-listenbrainz-token"]').text()).toBe(
        'Kein ListenBrainz-Token für dieses Profil. Wiedergaben werden nicht gescrobbelt, Loves sind nicht verfügbar.',
      )
    })

    it('shows no hint for a profile among two that has a token but no username', async () => {
      const wrapper = await mountView([
        david,
        { id: 'u3', name: 'Cleo', hasListenBrainzToken: true },
      ])

      const cleo = row(wrapper, 1)
      expect(cleo.find('[data-testid="user-no-listenbrainz"]').exists()).toBe(false)
      expect(cleo.find('[data-testid="user-no-listenbrainz-token"]').exists()).toBe(false)
      expect(cleo.find('[data-testid="user-uses-global-listenbrainz"]').exists()).toBe(false)
    })

    it('points a single profile without own account at the shared account instead', async () => {
      const wrapper = await mountView([inna])

      expect(row(wrapper, 0).find('[data-testid="user-no-listenbrainz"]').exists()).toBe(false)
      expect(row(wrapper, 0).find('[data-testid="user-uses-global-listenbrainz"]').text()).toBe(
        'Uses the shared ListenBrainz account from the ListenBrainz section.',
      )
    })

    it('points a single profile at the shared account in German', async () => {
      const wrapper = await mountView([inna], 'de')

      expect(row(wrapper, 0).find('[data-testid="user-uses-global-listenbrainz"]').text()).toBe(
        'Nutzt den gemeinsamen ListenBrainz-Account aus dem Abschnitt „ListenBrainz“.',
      )
    })
  })

  describe('save profile', () => {
    it('renames a profile without touching its ListenBrainz credentials', async () => {
      vi.mocked(renameUser).mockResolvedValue(ok(undefined))
      const wrapper = await mountView([david, inna])

      await row(wrapper, 1).find('[data-testid="user-name-input"]').setValue('  Inna G  ')
      await row(wrapper, 1).find('[data-testid="user-save-button"]').trigger('submit')
      await flushPromises()

      expect(renameUser).toHaveBeenCalledWith('u2', 'Inna G')
      expect(setUserListenBrainz).not.toHaveBeenCalled()
      expect(getUsers).toHaveBeenCalledTimes(2)
    })

    it('saves a new ListenBrainz username alone, never sending a token', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(
        ok({ ...inna, listenBrainzUsername: 'inna_lb' }),
      )
      const wrapper = await mountView([david, inna])

      await row(wrapper, 1).find('[data-testid="user-lb-username-input"]').setValue('inna_lb')
      await row(wrapper, 1).find('form').trigger('submit')
      await flushPromises()

      expect(setUserListenBrainz).toHaveBeenCalledTimes(1)
      expect(setUserListenBrainz).toHaveBeenCalledWith('u2', { username: 'inna_lb' })
      expect(renameUser).not.toHaveBeenCalled()
    })

    it('sends a typed token together with the changed username and shows the saved note', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(
        ok({ ...inna, listenBrainzUsername: 'inna_lb', hasListenBrainzToken: true }),
      )
      const wrapper = await mountView([david, inna])

      await row(wrapper, 1).find('[data-testid="user-lb-username-input"]').setValue('inna_lb')
      await row(wrapper, 1).find('[data-testid="user-lb-token-input"]').setValue('tok-inna')
      await row(wrapper, 1).find('form').trigger('submit')
      await flushPromises()

      expect(setUserListenBrainz).toHaveBeenCalledWith('u2', {
        username: 'inna_lb',
        token: 'tok-inna',
      })
      expect(row(wrapper, 1).find('[data-testid="user-saved"]').text()).toBe('Profile saved')
      expect(row(wrapper, 0).find('[data-testid="user-saved"]').exists()).toBe(false)
    })

    it('replaces only the token when the username is unchanged', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(ok(david))
      const wrapper = await mountView([david, inna])

      await row(wrapper, 0).find('[data-testid="user-lb-token-input"]').setValue('tok-new')
      await row(wrapper, 0).find('form').trigger('submit')
      await flushPromises()

      expect(setUserListenBrainz).toHaveBeenCalledWith('u1', { token: 'tok-new' })
    })

    it('keeps the stored token when the token field is left empty', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(ok(david))
      const wrapper = await mountView([david, inna])

      await row(wrapper, 0).find('[data-testid="user-lb-username-input"]').setValue('gontrum2')
      await row(wrapper, 0).find('form').trigger('submit')
      await flushPromises()

      const sent = vi.mocked(setUserListenBrainz).mock.calls[0]?.[1]
      expect(sent).toEqual({ username: 'gontrum2' })
      expect(sent !== undefined && 'token' in sent).toBe(false)
    })

    it('clears the username when the field is emptied, still without a token key', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(
        ok({ ...david, listenBrainzUsername: undefined }),
      )
      const wrapper = await mountView([david, inna])

      await row(wrapper, 0).find('[data-testid="user-lb-username-input"]').setValue('')
      await row(wrapper, 0).find('form').trigger('submit')
      await flushPromises()

      expect(setUserListenBrainz).toHaveBeenCalledWith('u1', { username: '' })
    })

    it('sends nothing when nothing changed', async () => {
      const wrapper = await mountView([david, inna])

      await row(wrapper, 0).find('form').trigger('submit')
      await flushPromises()

      expect(renameUser).not.toHaveBeenCalled()
      expect(setUserListenBrainz).not.toHaveBeenCalled()
    })

    it('empties the token field after a successful save', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(ok(david))
      vi.mocked(getUsers).mockResolvedValue(ok({ users: [{ ...david }, inna] }))
      const wrapper = await mountView([david, inna])
      vi.mocked(getUsers).mockResolvedValue(ok({ users: [{ ...david }, inna] }))

      await row(wrapper, 0).find('[data-testid="user-lb-token-input"]').setValue('tok-new')
      await row(wrapper, 0).find('form').trigger('submit')
      await flushPromises()

      expect(
        row(wrapper, 0).find<HTMLInputElement>('[data-testid="user-lb-token-input"]').element.value,
      ).toBe('')
    })

    it('shows the action error when the server rejects the credentials', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(err(serverError))
      const wrapper = await mountView([david, inna])

      await row(wrapper, 1).find('[data-testid="user-lb-username-input"]').setValue('inna_lb')
      await row(wrapper, 1).find('form').trigger('submit')
      await flushPromises()

      expect(wrapper.find('[data-testid="user-action-error"]').text()).toBe(
        'Could not update profiles. Please try again.',
      )
      expect(row(wrapper, 1).find('[data-testid="user-saved"]').exists()).toBe(false)
    })

    it('stops before the credentials when the rename fails', async () => {
      vi.mocked(renameUser).mockResolvedValue(err(serverError))
      const wrapper = await mountView([david, inna])

      await row(wrapper, 1).find('[data-testid="user-name-input"]').setValue('Inna G')
      await row(wrapper, 1).find('[data-testid="user-lb-username-input"]').setValue('inna_lb')
      await row(wrapper, 1).find('form').trigger('submit')
      await flushPromises()

      expect(setUserListenBrainz).not.toHaveBeenCalled()
      expect(wrapper.find('[data-testid="user-action-error"]').exists()).toBe(true)
    })
  })

  describe('clear token', () => {
    it('sends an explicit blank token for that profile only', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(
        ok({ ...david, hasListenBrainzToken: false }),
      )
      const wrapper = await mountView([david, inna])

      await row(wrapper, 0).find('[data-testid="user-lb-token-clear"]').trigger('click')
      await flushPromises()

      expect(setUserListenBrainz).toHaveBeenCalledTimes(1)
      expect(setUserListenBrainz).toHaveBeenCalledWith('u1', { token: '' })
    })

    it('shows the action error when clearing fails', async () => {
      vi.mocked(setUserListenBrainz).mockResolvedValue(err(serverError))
      const wrapper = await mountView([david, inna])

      await row(wrapper, 0).find('[data-testid="user-lb-token-clear"]').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-testid="user-action-error"]').exists()).toBe(true)
    })
  })

  describe('add profile', () => {
    it('creates a profile from the trimmed name and clears the input', async () => {
      vi.mocked(createUser).mockResolvedValue(ok({ id: 'u3', name: 'Cleo' }))
      const wrapper = await mountView([david, inna])

      await wrapper.find('[data-testid="new-user-input"]').setValue('  Cleo ')
      await wrapper.find('[data-testid="add-user-button"]').trigger('submit')
      await flushPromises()

      expect(createUser).toHaveBeenCalledWith('Cleo')
      expect(wrapper.find<HTMLInputElement>('[data-testid="new-user-input"]').element.value).toBe(
        '',
      )
    })

    it('ignores a blank name', async () => {
      const wrapper = await mountView([david])

      await wrapper.find('[data-testid="new-user-input"]').setValue('   ')
      await wrapper.find('[data-testid="add-user-button"]').trigger('submit')
      await flushPromises()

      expect(createUser).not.toHaveBeenCalled()
    })

    it('keeps the typed name and shows the action error when creating fails', async () => {
      vi.mocked(createUser).mockResolvedValue(err(serverError))
      const wrapper = await mountView([david])

      await wrapper.find('[data-testid="new-user-input"]').setValue('Cleo')
      await wrapper.find('[data-testid="add-user-button"]').trigger('submit')
      await flushPromises()

      expect(wrapper.find<HTMLInputElement>('[data-testid="new-user-input"]').element.value).toBe(
        'Cleo',
      )
      expect(wrapper.find('[data-testid="user-action-error"]').exists()).toBe(true)
    })

    it('labels the add control in German', async () => {
      const wrapper = await mountView([david], 'de')

      expect(wrapper.find('[data-testid="add-user-button"]').text()).toBe('Profil hinzufügen')
      expect(wrapper.find('label[for="new-user-name"]').text()).toBe('Neues Profil')
    })
  })

  describe('delete profile', () => {
    it('asks for a second tap before deleting', async () => {
      vi.mocked(deleteUser).mockResolvedValue(ok(undefined))
      const wrapper = await mountView([david, inna])
      const button = row(wrapper, 1).find('[data-testid="user-delete-button"]')

      expect(button.text()).toBe('Delete profile')
      await button.trigger('click')
      expect(deleteUser).not.toHaveBeenCalled()
      expect(button.text()).toBe('Delete?')

      await button.trigger('click')
      await flushPromises()

      expect(deleteUser).toHaveBeenCalledWith('u2')
      expect(deleteUser).toHaveBeenCalledTimes(1)
    })

    it('disarms the confirmation after three seconds', async () => {
      vi.useFakeTimers()
      const wrapper = await mountView([david, inna])
      const button = row(wrapper, 1).find('[data-testid="user-delete-button"]')

      await button.trigger('click')
      vi.advanceTimersByTime(3000)
      await wrapper.vm.$nextTick()
      expect(button.text()).toBe('Delete profile')

      await button.trigger('click')
      expect(deleteUser).not.toHaveBeenCalled()
    })

    it('shows the action error when deleting fails', async () => {
      vi.mocked(deleteUser).mockResolvedValue(err({ ...serverError, status: 404 }))
      const wrapper = await mountView([david, inna])
      const button = row(wrapper, 1).find('[data-testid="user-delete-button"]')

      await button.trigger('click')
      await button.trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-testid="user-action-error"]').exists()).toBe(true)
    })
  })

  describe('device profile', () => {
    it('marks the stored profile and switches the device profile on "This is me"', async () => {
      localStorage.setItem(SELECTED_USER_KEY, 'u1')
      const wrapper = await mountView([david, inna])

      expect(row(wrapper, 0).find('[data-testid="this-is-me-marker"]').exists()).toBe(true)
      await row(wrapper, 1).find('[data-testid="this-is-me-button"]').trigger('click')

      expect(localStorage.getItem(SELECTED_USER_KEY)).toBe('u2')
      expect(row(wrapper, 1).find('[data-testid="this-is-me-marker"]').exists()).toBe(true)
      expect(row(wrapper, 0).find('[data-testid="this-is-me-button"]').exists()).toBe(true)
    })

    it('names the active listener as scrobble target only with two or more profiles', async () => {
      const multi = await mountView([inna, david], 'en', 'u1')
      expect(multi.find('[data-testid="scrobble-target"]').text()).toBe(
        'Currently scrobbling to: David',
      )

      const single = await mountView([david], 'en', 'u1')
      expect(single.find('[data-testid="scrobble-target"]').exists()).toBe(false)
      expect(single.find('[data-testid="scrobble-target-none"]').exists()).toBe(false)
    })

    it('says nobody is scrobbled when the active listener of two has no token, never naming another profile', async () => {
      const wrapper = await mountView([david, inna], 'en', 'u2')

      expect(wrapper.find('[data-testid="scrobble-target"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="scrobble-target-none"]').text()).toBe(
        'Nobody is being scrobbled right now.',
      )
    })

    it('says nobody is scrobbled when no active listener is known among two, in German', async () => {
      const wrapper = await mountView([david, inna], 'de')

      expect(wrapper.find('[data-testid="scrobble-target"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="scrobble-target-none"]').text()).toBe(
        'Gerade wird niemand gescrobbelt.',
      )
    })

    it('names a token-only active listener among two as scrobble target', async () => {
      const wrapper = await mountView(
        [david, { id: 'u3', name: 'Cleo', hasListenBrainzToken: true }],
        'en',
        'u3',
      )

      expect(wrapper.find('[data-testid="scrobble-target"]').text()).toBe(
        'Currently scrobbling to: Cleo',
      )
    })
  })

  it('never sends a token the user did not type', async () => {
    vi.mocked(renameUser).mockResolvedValue(ok(undefined))
    vi.mocked(setUserListenBrainz).mockResolvedValue(ok(david))
    vi.mocked(createUser).mockResolvedValue(ok({ id: 'u3', name: 'Cleo' }))
    const wrapper = await mountView([david, inna])

    await row(wrapper, 0).find('[data-testid="user-name-input"]').setValue('Dave')
    await row(wrapper, 0).find('[data-testid="user-lb-username-input"]').setValue('dave_lb')
    await row(wrapper, 0).find('form').trigger('submit')
    await flushPromises()
    await row(wrapper, 1).find('[data-testid="user-name-input"]').setValue('Inna G')
    await row(wrapper, 1).find('form').trigger('submit')
    await flushPromises()
    await wrapper.find('[data-testid="new-user-input"]').setValue('Cleo')
    await wrapper.find('[data-testid="add-user-button"]').trigger('submit')
    await flushPromises()

    const bodies = allSentBodies()
    expect(bodies.length).toBeGreaterThan(0)
    expect(JSON.stringify(bodies)).not.toContain('token')
  })
})
