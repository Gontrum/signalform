/**
 * Settings — the headings and labels of the credential fields.
 * "Fanart.tv", "Discogs", "ListenBrainz" and "API" are names and stay put;
 * only the German compound around them changes.
 *
 * Own file because SettingsView.test.ts is already over 20 KB.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount, VueWrapper, flushPromises } from '@vue/test-utils'
import SettingsView from '@/domains/settings/ui/SettingsView.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import type { Language } from '@/types/i18n'

const isPhone = ref(false)

vi.mock('@/app/useResponsiveLayout', () => ({
  useResponsiveLayout: (): {
    readonly isPhone: typeof isPhone
    readonly isTablet: ReturnType<typeof ref<boolean>>
    readonly isDesktop: ReturnType<typeof ref<boolean>>
  } => ({
    isPhone,
    isTablet: ref(false),
    isDesktop: ref(true),
  }),
}))

vi.mock('@/platform/api/configApi', async () => {
  const { ok } = await import('@signalform/shared')
  const config = {
    lmsHost: '192.168.1.100',
    lmsPort: 9000,
    playerId: 'aa:bb:cc:dd:ee:ff',
    hasFanartKey: false,
    hasDiscogsToken: false,
    hasListenBrainzToken: false,
    isConfigured: true,
    configuredAt: '2024-01-01T00:00:00Z',
    personalRadioEnabled: false,
    scrobblingEnabled: false,
    personalRadioDiscovery: 50,
  }
  return {
    getConfig: vi.fn().mockResolvedValue(ok(config)),
    updateConfig: vi.fn().mockResolvedValue(ok(config)),
  }
})

vi.mock('@/platform/api/setupApi', async () => {
  const { ok } = await import('@signalform/shared')
  return {
    discoverServers: vi.fn().mockResolvedValue(ok([])),
    getPlayers: vi.fn().mockResolvedValue(ok([])),
  }
})

const mountView = async (language: Language): Promise<VueWrapper> => {
  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)

  const router = await createTestRouter([
    { path: '/settings', name: 'settings', component: SettingsView },
    { path: '/setup', name: 'setup', component: { template: '<div />' } },
    { path: '/', name: 'home', component: { template: '<div />' } },
  ])

  const wrapper = mount(SettingsView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const sectionHeadingOf = (wrapper: VueWrapper, testId: string): string | undefined =>
  wrapper
    .get(`[data-testid="${testId}"]`)
    .element.closest('section')
    ?.querySelector('h2')
    ?.textContent?.trim()

const apiKeyTexts = (
  wrapper: VueWrapper,
): {
  readonly imagesAndTagsHeading: string | undefined
  readonly listenBrainzHeading: string | undefined
  readonly fanartKey: string
  readonly discogsToken: string
  readonly discogsHint: string
  readonly listenBrainzUsername: string
  readonly listenBrainzToken: string
  readonly listenBrainzHint: string
} => ({
  imagesAndTagsHeading: sectionHeadingOf(wrapper, 'fanart-key-input'),
  listenBrainzHeading: sectionHeadingOf(wrapper, 'listenbrainz-token-input'),
  fanartKey: wrapper.find('label[for="fanart-key"]').text(),
  discogsToken: wrapper.find('label[for="discogs-token"]').text(),
  discogsHint: wrapper.find('label[for="discogs-token"] ~ p').text(),
  listenBrainzUsername: wrapper.find('label[for="listenbrainz-username"]').text(),
  listenBrainzToken: wrapper.find('label[for="listenbrainz-token"]').text(),
  listenBrainzHint: wrapper.find('label[for="listenbrainz-token"] ~ p').text(),
})

describe('SettingsView — credential section labels', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isPhone.value = false
  })

  it('names the sections and their fields in English', async () => {
    expect(apiKeyTexts(await mountView('en'))).toEqual({
      imagesAndTagsHeading: 'Artist images & tags',
      listenBrainzHeading: 'ListenBrainz',
      fanartKey: 'Fanart.tv API Key',
      discogsToken: 'Discogs Token',
      discogsHint: 'Optional. Increases the rate limit for tag imports.',
      listenBrainzUsername: 'ListenBrainz Username',
      listenBrainzToken: 'ListenBrainz Token',
      listenBrainzHint: 'Find your user token at listenbrainz.org/settings.',
    })
  })

  it('names the sections and their fields in German without renaming the services', async () => {
    expect(apiKeyTexts(await mountView('de'))).toEqual({
      imagesAndTagsHeading: 'Künstlerbilder & Tags',
      listenBrainzHeading: 'ListenBrainz',
      fanartKey: 'Fanart.tv-API-Schlüssel',
      discogsToken: 'Discogs-Token',
      discogsHint: 'Optional. Erhöht das Rate-Limit beim Tag-Import.',
      listenBrainzUsername: 'ListenBrainz-Benutzername',
      listenBrainzToken: 'ListenBrainz-Token',
      listenBrainzHint: 'Dein Benutzertoken findest du unter listenbrainz.org/settings.',
    })
  })
})

const placeholders = (
  wrapper: VueWrapper,
): {
  readonly fanartKey: string | undefined
  readonly discogsToken: string | undefined
  readonly listenBrainzToken: string | undefined
} => ({
  fanartKey: wrapper.find('[data-testid="fanart-key-input"]').attributes('placeholder'),
  discogsToken: wrapper.find('[data-testid="discogs-token-input"]').attributes('placeholder'),
  listenBrainzToken: wrapper
    .find('[data-testid="listenbrainz-token-input"]')
    .attributes('placeholder'),
})

// The empty-field placeholder is the only text in this section that no label
// repeats, so a copy of the English string here reads as English to a German
// user and nothing else on the screen contradicts it. That is what shipped.
describe('SettingsView — the placeholder of an API key field', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isPhone.value = false
  })

  it('invites a key in English while no key is stored', async () => {
    expect(placeholders(await mountView('en'))).toEqual({
      fanartKey: 'Optional — enables artist hero images',
      discogsToken: 'Optional — raises the rate limit for tag imports',
      listenBrainzToken: 'Paste your ListenBrainz user token',
    })
  })

  it('invites a key in German while no key is stored', async () => {
    expect(placeholders(await mountView('de'))).toEqual({
      fanartKey: 'Optional – aktiviert Künstlerbilder',
      discogsToken: 'Optional – erhöht das Rate-Limit beim Tag-Import',
      listenBrainzToken: 'ListenBrainz-Benutzertoken einfügen',
    })
  })
})

const configuredBadges = (wrapper: VueWrapper): readonly string[] => [
  wrapper.find('[data-testid="fanart-key-configured"]').text(),
  wrapper.find('[data-testid="discogs-token-configured"]').text(),
  wrapper.find('[data-testid="listenbrainz-token-configured"]').text(),
]

const switchTo = async (language: Language): Promise<void> => {
  useI18nStore().setLanguage(language)
  await nextTick()
}

describe('SettingsView — the badge marking a stored API key', () => {
  // The badge only renders once the server reports a stored key, so this suite
  // needs its own config; the mock factory answers "nothing stored".
  beforeEach(async () => {
    vi.clearAllMocks()
    isPhone.value = false

    const { getConfig } = await import('@/platform/api/configApi')
    const { ok } = await import('@signalform/shared')
    vi.mocked(getConfig).mockResolvedValue(
      ok({
        lmsHost: '192.168.1.100',
        lmsPort: 9000,
        playerId: 'aa:bb:cc:dd:ee:ff',
        hasFanartKey: true,
        hasDiscogsToken: true,
        hasListenBrainzToken: true,
        isConfigured: true,
        configuredAt: '2024-01-01T00:00:00Z',
        language: 'en',
        personalRadioEnabled: false,
        scrobblingEnabled: false,
        personalRadioDiscovery: 50,
      }),
    )
  })

  // The check mark is a glyph, not a word: it survives the switch untouched.
  it('marks all three fields in English and follows a later switch to German', async () => {
    const wrapper = await mountView('en')
    expect(configuredBadges(wrapper)).toEqual(['✓ configured', '✓ configured', '✓ configured'])

    await switchTo('de')

    expect(configuredBadges(wrapper)).toEqual(['✓ hinterlegt', '✓ hinterlegt', '✓ hinterlegt'])
  })

  it('swaps the placeholder for the replace hint in both languages', async () => {
    const wrapper = await mountView('en')
    expect(placeholders(wrapper)).toEqual({
      fanartKey: 'Enter new key to replace',
      discogsToken: 'Enter new token to replace',
      listenBrainzToken: 'Enter new token to replace',
    })

    await switchTo('de')

    expect(placeholders(wrapper)).toEqual({
      fanartKey: 'Neuen Schlüssel eingeben, um zu ersetzen',
      discogsToken: 'Neues Token eingeben, um zu ersetzen',
      listenBrainzToken: 'Neues Token eingeben, um zu ersetzen',
    })
  })
})
