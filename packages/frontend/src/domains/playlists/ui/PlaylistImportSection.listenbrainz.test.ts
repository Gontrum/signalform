import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import type { ApiUser } from '@/platform/api/usersApi'
import type { DiscoveryImportSource } from '@/platform/api/playlistImportApi'
import { setupTestEnv } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import { useUserStore } from '@/domains/user/shell/useUserStore'

const { mockGetConfig, submitDiscoveryMock } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  submitDiscoveryMock:
    vi.fn<(source: DiscoveryImportSource, limit: number, name?: string) => Promise<void>>(),
}))

vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))

vi.mock('../shell/usePlaylistImport', () => ({
  usePlaylistImport: vi.fn(() => ({
    isImporting: ref(false),
    result: ref(undefined),
    errorKind: ref(undefined),
    submitText: vi.fn(),
    submitDiscovery: submitDiscoveryMock,
  })),
}))

import PlaylistImportSection from './PlaylistImportSection.vue'

const ada: ApiUser = {
  id: 'u1',
  name: 'Ada',
  listenBrainzUsername: 'ada_lb',
  hasListenBrainzToken: true,
}
const ben: ApiUser = { id: 'u2', name: 'Ben', hasListenBrainzToken: false }

const openDiscovery = async (
  globalUsername: string | undefined,
  profiles: readonly ApiUser[],
  selectedUserId: string | undefined,
): Promise<VueWrapper> => {
  mockGetConfig.mockResolvedValue(
    ok({
      hasListenBrainzToken: false,
      ...(globalUsername !== undefined ? { listenBrainzUsername: globalUsername } : {}),
    }),
  )
  const userStore = useUserStore()
  userStore.$patch({ users: profiles, selectedUserId: selectedUserId })

  const wrapper = mount(PlaylistImportSection)
  await flushPromises()
  await wrapper.find('[data-testid="playlist-import-toggle"]').trigger('click')
  await wrapper.find('[data-testid="playlist-import-source-discovery"]').setValue()
  return wrapper
}

const disabledKinds = (wrapper: VueWrapper): readonly string[] =>
  wrapper
    .findAll('[data-testid="playlist-import-discovery-kind"] option')
    .filter((option) => option.attributes('disabled') !== undefined)
    .map((option) => option.attributes('value') ?? '')

const isSubmitDisabled = (wrapper: VueWrapper): boolean =>
  wrapper.find('[data-testid="playlist-import-submit"]').attributes('disabled') !== undefined

const hint = (wrapper: VueWrapper): ReturnType<VueWrapper['find']> =>
  wrapper.find('[data-testid="playlist-import-profile-listenbrainz-hint"]')

describe('PlaylistImportSection — ListenBrainz sources per profile', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
  })

  it('disables the account-bound sources with the profile hint when the selected profile of two has no account although the global one exists', async () => {
    const wrapper = await openDiscovery('shared_lb', [ada, ben], 'u2')

    expect(disabledKinds(wrapper)).toEqual(['top-tracks', 'loved', 'recommended'])
    expect(isSubmitDisabled(wrapper)).toBe(true)
    expect(hint(wrapper).text()).toBe(
      'No ListenBrainz account for this profile. Plays are not scrobbled, and loves and personal radio are unavailable.',
    )
  })

  it('keeps tag and artist sources usable for a profile without an account', async () => {
    const wrapper = await openDiscovery('shared_lb', [ada, ben], 'u2')

    await wrapper.find('[data-testid="playlist-import-discovery-kind"]').setValue('artist')
    await wrapper.find('[data-testid="playlist-import-discovery-artist"]').setValue('Radiohead')

    expect(isSubmitDisabled(wrapper)).toBe(false)
  })

  it('enables every source without a hint when the selected profile has its own account and the global one is missing', async () => {
    const wrapper = await openDiscovery(undefined, [ada, ben], 'u1')

    expect(disabledKinds(wrapper)).toEqual([])
    expect(isSubmitDisabled(wrapper)).toBe(false)
    expect(hint(wrapper).exists()).toBe(false)
  })

  it('points a single installation without an account to the settings, in both languages', async () => {
    const wrapper = await openDiscovery(undefined, [], undefined)

    expect(disabledKinds(wrapper)).toEqual(['top-tracks', 'loved', 'recommended'])
    expect(hint(wrapper).text()).toBe(
      'ListenBrainz is not set up. Add your ListenBrainz username in Settings.',
    )

    useI18nStore().setLanguage('de')
    await flushPromises()
    expect(hint(wrapper).text()).toBe(
      'ListenBrainz ist nicht eingerichtet. Trage in den Einstellungen deinen ListenBrainz-Namen ein.',
    )
  })

  it('leaves every source enabled when the config cannot be read', async () => {
    mockGetConfig.mockResolvedValueOnce(err({ type: 'NETWORK_ERROR', message: 'offline' }))
    const wrapper = mount(PlaylistImportSection)
    await flushPromises()
    await wrapper.find('[data-testid="playlist-import-toggle"]').trigger('click')
    await wrapper.find('[data-testid="playlist-import-source-discovery"]').setValue()

    expect(disabledKinds(wrapper)).toEqual([])
  })
})
