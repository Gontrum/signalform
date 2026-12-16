import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import type { ComputedRef, Ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18nStore } from '@/app/i18nStore'
import {
  getConfig,
  updateConfig,
  type ConfigApiError,
  type MaskedConfig,
} from '@/platform/api/configApi'
import {
  discoverServers,
  getPlayers,
  type DiscoveredServer,
  type LmsPlayer,
} from '@/platform/api/setupApi'
import type { Language } from '@/types/i18n'
import { scrobblingToggleAvailable, toGlobalListenBrainz } from '@/domains/user/core/service'
import { useUserStore } from '@/domains/user/shell/useUserStore'
import {
  createSettingsConfigUpdate,
  parseSettingsPort,
  resolveSettingsLanguage,
} from '../core/service'
import { createInstantSave } from './createInstantSave'

type UseSettingsViewResult = {
  readonly lmsHost: Ref<string>
  readonly lmsPort: Ref<string>
  readonly lmsMacAddress: Ref<string>
  readonly playerId: Ref<string>
  readonly fanartApiKey: Ref<string>
  readonly discogsToken: Ref<string>
  readonly listenBrainzUsername: Ref<string>
  readonly listenBrainzToken: Ref<string>
  readonly language: Ref<Language>
  readonly hasFanartKey: Ref<boolean>
  readonly hasDiscogsToken: Ref<boolean>
  readonly hasListenBrainzToken: Ref<boolean>
  readonly discovering: Ref<boolean>
  readonly discoveredServers: Ref<readonly DiscoveredServer[]>
  readonly discoverError: Ref<string>
  readonly showServerDropdown: Ref<boolean>
  readonly loadingPlayers: Ref<boolean>
  readonly players: Ref<readonly LmsPlayer[]>
  readonly playersError: Ref<string>
  readonly showPlayerDropdown: Ref<boolean>
  readonly saving: Ref<boolean>
  readonly saveSuccess: Ref<boolean>
  readonly saveError: Ref<string>
  readonly loading: Ref<boolean>
  readonly loadError: Ref<string>
  readonly personalRadioEnabled: Ref<boolean>
  readonly scrobblingEnabled: Ref<boolean>
  readonly scrobblingAvailable: ComputedRef<boolean>
  readonly personalRadioDiscovery: Ref<number>
  readonly t: (key: import('@/i18n').MessageKey) => string
  readonly goBack: () => void
  readonly discover: () => Promise<void>
  readonly selectServer: (server: DiscoveredServer) => void
  readonly listPlayers: () => Promise<void>
  readonly selectPlayer: (player: LmsPlayer) => void
  readonly save: () => Promise<void>
  readonly runSetupWizard: () => void
  readonly handleDiscoveryChange: (value: number) => Promise<void>
  readonly handlePersonalRadioToggle: (value: boolean) => Promise<void>
  readonly handleScrobblingToggle: (value: boolean) => Promise<void>
}

const getLoadErrorKey = (result: {
  readonly ok: false
  readonly error: ConfigApiError
}): string => {
  return result.error.type === 'NETWORK_ERROR' ||
    result.error.type === 'SERVER_ERROR' ||
    result.error.type === 'PARSE_ERROR'
    ? 'settings.error.loadFailed'
    : 'settings.error.loadFailed'
}

const applyLoadedConfig = (
  config: MaskedConfig,
  fallbackLanguage: Language,
  state: {
    readonly lmsHost: Ref<string>
    readonly lmsPort: Ref<string>
    readonly lmsMacAddress: Ref<string>
    readonly playerId: Ref<string>
    readonly hasFanartKey: Ref<boolean>
    readonly hasDiscogsToken: Ref<boolean>
    readonly listenBrainzUsername: Ref<string>
    readonly hasListenBrainzToken: Ref<boolean>
    readonly language: Ref<Language>
    readonly personalRadioEnabled: Ref<boolean>
    readonly scrobblingEnabled: Ref<boolean>
    readonly personalRadioDiscovery: Ref<number>
  },
): Language => {
  const resolvedLanguage = resolveSettingsLanguage(config.language, fallbackLanguage)
  state.lmsHost.value = config.lmsHost
  state.lmsPort.value = String(config.lmsPort)
  state.lmsMacAddress.value = config.lmsMacAddress ?? ''
  state.playerId.value = config.playerId
  state.hasFanartKey.value = config.hasFanartKey
  state.hasDiscogsToken.value = config.hasDiscogsToken
  state.listenBrainzUsername.value = config.listenBrainzUsername ?? ''
  state.hasListenBrainzToken.value = config.hasListenBrainzToken
  state.language.value = resolvedLanguage
  state.personalRadioEnabled.value = config.personalRadioEnabled ?? false
  state.scrobblingEnabled.value = config.scrobblingEnabled ?? false
  state.personalRadioDiscovery.value = config.personalRadioDiscovery ?? 50
  return resolvedLanguage
}

export const useSettingsView = (): UseSettingsViewResult => {
  const router = useRouter()
  const i18nStore = useI18nStore()
  const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)

  const lmsHost = ref('')
  const lmsPort = ref('9000')
  const lmsMacAddress = ref('')
  const playerId = ref('')
  const fanartApiKey = ref('')
  const discogsToken = ref('')
  const listenBrainzUsername = ref('')
  const listenBrainzToken = ref('')
  const language = ref<Language>('en')

  const hasFanartKey = ref(false)
  const hasDiscogsToken = ref(false)
  const hasListenBrainzToken = ref(false)

  const discovering = ref(false)
  const discoveredServers = ref<readonly DiscoveredServer[]>([])
  const discoverError = ref('')
  const showServerDropdown = ref(false)

  const loadingPlayers = ref(false)
  const players = ref<readonly LmsPlayer[]>([])
  const playersError = ref('')
  const showPlayerDropdown = ref(false)

  const saving = ref(false)
  const saveSuccess = ref(false)
  const saveError = ref('')

  const loading = ref(true)
  const loadError = ref('')

  // Personal Radio settings
  const personalRadioEnabled = ref(false)
  const scrobblingEnabled = ref(false)
  const personalRadioDiscovery = ref(50)

  const { users } = storeToRefs(useUserStore())
  const scrobblingAvailable = computed(() =>
    scrobblingToggleAvailable(
      users.value,
      toGlobalListenBrainz({
        listenBrainzUsername: listenBrainzUsername.value,
        hasListenBrainzToken: hasListenBrainzToken.value,
      }),
    ),
  )

  onMounted(async () => {
    loading.value = true
    loadError.value = ''

    const result = await getConfig()
    loading.value = false

    if (!result.ok) {
      loadError.value = getLoadErrorKey(result)
      return
    }

    const loadedLanguage = applyLoadedConfig(result.value, i18nStore.currentLanguage, {
      lmsHost,
      lmsPort,
      lmsMacAddress,
      playerId,
      hasFanartKey,
      hasDiscogsToken,
      listenBrainzUsername,
      hasListenBrainzToken,
      language,
      personalRadioEnabled,
      scrobblingEnabled,
      personalRadioDiscovery,
    })

    i18nStore.initLanguageFromConfig(loadedLanguage)
  })

  const goBack = (): void => {
    void router.push({ name: 'home' })
  }

  const discover = async (): Promise<void> => {
    discovering.value = true
    discoverError.value = ''
    showServerDropdown.value = false

    const result = await discoverServers()
    discovering.value = false

    if (!result.ok) {
      discoverError.value = 'failed'
      return
    }

    discoveredServers.value = result.value
    if (result.value.length === 0) {
      discoverError.value = 'none'
      return
    }

    showServerDropdown.value = true
  }

  const selectServer = (server: DiscoveredServer): void => {
    lmsHost.value = server.host
    lmsPort.value = String(server.port)
    showServerDropdown.value = false
  }

  const listPlayers = async (): Promise<void> => {
    const host = lmsHost.value.trim()
    if (host === '') {
      return
    }

    const port = parseSettingsPort(lmsPort.value)
    loadingPlayers.value = true
    playersError.value = ''
    showPlayerDropdown.value = false

    const result = await getPlayers(host, port)
    loadingPlayers.value = false

    if (!result.ok) {
      playersError.value = `failed:${host}:${port}`
      return
    }

    players.value = result.value
    if (result.value.length === 0) {
      playersError.value = 'none'
      return
    }

    showPlayerDropdown.value = true
  }

  const selectPlayer = (player: LmsPlayer): void => {
    playerId.value = player.id
    showPlayerDropdown.value = false
  }

  const save = async (): Promise<void> => {
    saving.value = true
    saveSuccess.value = false
    saveError.value = ''

    const result = await updateConfig(
      createSettingsConfigUpdate({
        lmsHost: lmsHost.value,
        lmsPort: lmsPort.value,
        lmsMacAddress: lmsMacAddress.value,
        playerId: playerId.value,
        language: language.value,
        fanartApiKey: fanartApiKey.value,
        discogsToken: discogsToken.value,
        listenBrainzUsername: listenBrainzUsername.value,
        listenBrainzToken: listenBrainzToken.value,
      }),
    )

    saving.value = false

    if (!result.ok) {
      saveError.value = 'settings.error.saveFailed'
      return
    }

    saveSuccess.value = true
    hasFanartKey.value = result.value.hasFanartKey
    hasDiscogsToken.value = result.value.hasDiscogsToken
    hasListenBrainzToken.value = result.value.hasListenBrainzToken
    i18nStore.setLanguage(language.value)
    fanartApiKey.value = ''
    discogsToken.value = ''
    listenBrainzToken.value = ''
  }

  const runSetupWizard = (): void => {
    void router.push({ name: 'setup' })
  }

  const handlePersonalRadioToggle = createInstantSave({
    value: personalRadioEnabled,
    labelKey: 'settings.personalRadio',
    toUpdate: (value) => ({ personalRadioEnabled: value }),
  })

  const handleScrobblingToggle = createInstantSave({
    value: scrobblingEnabled,
    labelKey: 'settings.scrobbling',
    toUpdate: (value) => ({ scrobblingEnabled: value }),
  })

  const handleDiscoveryChange = createInstantSave({
    value: personalRadioDiscovery,
    labelKey: 'settings.discoverySlider',
    toUpdate: (value) => ({ personalRadioDiscovery: value }),
  })

  return {
    lmsHost,
    lmsPort,
    lmsMacAddress,
    playerId,
    fanartApiKey,
    discogsToken,
    listenBrainzUsername,
    listenBrainzToken,
    language,
    hasFanartKey,
    hasDiscogsToken,
    hasListenBrainzToken,
    discovering,
    discoveredServers,
    discoverError,
    showServerDropdown,
    loadingPlayers,
    players,
    playersError,
    showPlayerDropdown,
    saving,
    saveSuccess,
    saveError,
    loading,
    loadError,
    personalRadioEnabled,
    scrobblingEnabled,
    scrobblingAvailable,
    personalRadioDiscovery,
    t,
    goBack,
    discover,
    selectServer,
    listPlayers,
    selectPlayer,
    save,
    runSetupWizard,
    handleDiscoveryChange,
    handlePersonalRadioToggle,
    handleScrobblingToggle,
  }
}
