import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { findTag } from '@signalform/shared'
import { getConfig } from '@/platform/api/configApi'
import { useI18nStore } from '@/app/i18nStore'
import { useToastStore } from '@/app/toastStore'
import type { MessageKey } from '@/i18n'
import { LISTENBRAINZ_NOT_CONFIGURED } from '@/platform/api/listenBrainzNotConfigured'
import {
  NO_GLOBAL_LISTENBRAINZ,
  showListenBrainzSetupHint,
  toGlobalListenBrainz,
} from '@/domains/user/core/service'
import { useListenBrainzAvailability } from '@/domains/user/shell/useListenBrainzAvailability'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { playAlbum } from '@/platform/api/playbackApi'
import { startPersonalRadio } from '@/platform/api/personalRadioApi'
import { startLovedRadio } from '@/platform/api/lovedRadioApi'
import { useSearchStore } from './useSearchStore'
import {
  getDisplayedAlbumResults,
  getDisplayedArtistResults,
  getDisplayedTrackResults,
} from '../core/service'
import { buildSearchRouteQuery } from '../core/route-query'
import type { AutocompleteSuggestion, SearchResultsResponse, TrackResult } from '../core/types'
import type { TagSearchMatch } from '@/platform/api/searchApi'

export type { TagSearchMatch } from '@/platform/api/searchApi'

type UseSearchPanelResult = {
  readonly searchStore: ReturnType<typeof useSearchStore>
  readonly searchQuery: Ref<string>
  readonly searchInputEl: Ref<HTMLInputElement | null>
  readonly focusSearchInputUnlessTouch: () => void
  readonly showMinLengthHint: Ref<boolean>
  readonly showLoadingIndicator: Ref<boolean>
  readonly showAutocomplete: ComputedRef<boolean>
  readonly activeIndex: Ref<number>
  readonly showFullResults: ComputedRef<boolean>
  readonly activeTagId: ComputedRef<string | undefined>
  readonly submittedText: ComputedRef<string | undefined>
  readonly selectTag: (tagId: string | undefined) => void
  readonly displayedTracks: ComputedRef<readonly TrackResult[]>
  readonly displayedAlbums: ComputedRef<SearchResultsResponse['albums']>
  readonly displayedArtists: ComputedRef<SearchResultsResponse['artists']>
  readonly displayedTags: ComputedRef<readonly TagSearchMatch[]>
  readonly handleQueryChange: (event: Event) => void
  readonly handleArrowDown: () => void
  readonly handleArrowUp: () => void
  readonly handleEscapeKey: () => void
  readonly handleSelect: (suggestion: AutocompleteSuggestion) => void
  readonly handleEnterKey: () => Promise<void>
  readonly handlePlayTrack: (track: TrackResult) => Promise<void>
  readonly handleNavigateArtist: (payload: {
    readonly artistId: string | null
    readonly name: string
  }) => void
  readonly handleNavigateAlbum: (payload: { readonly albumId: string }) => void
  readonly handleNavigateTidalAlbum: (payload: {
    readonly title: string
    readonly artist: string
    readonly coverArtUrl?: string
    readonly trackUrls: ReadonlyArray<string>
    readonly trackTitles?: ReadonlyArray<string>
  }) => void
  readonly handlePlayAlbum: (albumId: string) => Promise<void>
  readonly backToSearch: () => Promise<void>
  readonly personalRadioEnabled: Ref<boolean>
  readonly personalRadioAvailable: ComputedRef<boolean>
  readonly showProfileListenBrainzHint: ComputedRef<boolean>
  readonly listenBrainzHintKey: ComputedRef<MessageKey>
  readonly personalRadioLoading: Ref<boolean>
  readonly handlePersonalRadioStart: () => Promise<void>
  readonly lovedRadioLoading: Ref<boolean>
  readonly startLovedRadioMode: () => Promise<void>
}

export const useSearchPanel = (): UseSearchPanelResult => {
  const router = useRouter()
  const route = useRoute()
  const searchStore = useSearchStore()
  const playbackStore = usePlaybackStore()
  const i18nStore = useI18nStore()
  const toastStore = useToastStore()

  const searchQuery = ref('')
  const searchInputEl = ref<HTMLInputElement | null>(null)
  const abortControllerRef = ref<AbortController | null>(null)
  const showMinLengthHint = ref(false)
  const showLoadingIndicator = ref(false)
  const isAutocompleteOpen = ref(false)
  const loadingTimer = ref<ReturnType<typeof setTimeout> | null>(null)
  const activeIndex = ref(-1)
  const personalRadioEnabled = ref(false)
  const personalRadioLoading = ref(false)
  const lovedRadioLoading = ref(false)
  const radioListenBrainzMissing = ref(false)
  const globalListenBrainz = ref(NO_GLOBAL_LISTENBRAINZ)
  const { listenBrainz, hasMultipleProfiles } = useListenBrainzAvailability(globalListenBrainz)
  const personalRadioAvailable = computed(() => listenBrainz.value.hasUsername)
  const showProfileListenBrainzHint = computed(
    () =>
      showListenBrainzSetupHint(listenBrainz.value, personalRadioEnabled.value) ||
      (personalRadioEnabled.value && radioListenBrainzMissing.value),
  )
  const listenBrainzHintKey = computed((): MessageKey =>
    hasMultipleProfiles.value
      ? 'settings.profileNoListenBrainz'
      : 'playlists.import.errorDiscoveryNotConfigured',
  )

  const activeTagId = computed(() =>
    typeof route.query.tag === 'string' ? findTag(route.query.tag)?.id : undefined,
  )

  const routeQuery = computed(() =>
    buildSearchRouteQuery({
      text: typeof route.query.q === 'string' ? route.query.q : '',
      tagId: activeTagId.value,
    }),
  )

  const submittedText = computed(() => routeQuery.value.q)

  const showFullResults = computed(() => routeQuery.value.full === 'true')

  const showAutocomplete = computed(() => !showFullResults.value || isAutocompleteOpen.value)

  const loadFullResults = (text: string): void => {
    if (!searchStore.fullResults || searchStore.searchQuery !== text) {
      void searchStore.searchFullResults(text)
    }
  }

  const selectTag = (tagId: string | undefined): void => {
    isAutocompleteOpen.value = false
    const nextQuery = buildSearchRouteQuery({ text: searchQuery.value, tagId })
    void router.push({ query: nextQuery })

    if (tagId === undefined && nextQuery.q !== undefined) {
      loadFullResults(nextQuery.q)
    }
  }

  const displayedTracks = computed(() =>
    getDisplayedTrackResults(searchQuery.value, searchStore.fullResults),
  )
  const displayedAlbums = computed(() =>
    getDisplayedAlbumResults(searchQuery.value, searchStore.fullResults),
  )
  const displayedArtists = computed(() =>
    getDisplayedArtistResults(searchQuery.value, searchStore.fullResults),
  )
  // No core ranking here on purpose: the backend already returns `tags` sorted
  // by displayName and matched against the query — unlike tracks/albums/artists,
  // there is no client-side re-ranking or cap to apply.
  const displayedTags = computed(
    (): readonly TagSearchMatch[] => searchStore.fullResults?.tags ?? [],
  )

  const debouncedAutocomplete = useDebounceFn(async (): Promise<void> => {
    if (!isAutocompleteOpen.value) {
      return
    }

    const query = searchQuery.value.trim()

    if (query.length < 2) {
      searchStore.clearAutocompleteSuggestions()
      showMinLengthHint.value = query.length === 1
      return
    }

    showMinLengthHint.value = false

    if (abortControllerRef.value) {
      abortControllerRef.value.abort()
    }

    if (loadingTimer.value !== null) {
      clearTimeout(loadingTimer.value)
      loadingTimer.value = null
    }

    loadingTimer.value = setTimeout((): void => {
      showLoadingIndicator.value = true
    }, 150)

    abortControllerRef.value = new AbortController()

    try {
      await searchStore.fetchAutocompleteSuggestions(query, {
        signal: abortControllerRef.value.signal,
      })
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        return
      }
    } finally {
      if (loadingTimer.value !== null) {
        clearTimeout(loadingTimer.value)
        loadingTimer.value = null
      }
      showLoadingIndicator.value = false
    }
  }, 300)

  const handleQueryChange = (event: Event): void => {
    if (!(event.target instanceof HTMLInputElement)) {
      return
    }

    searchQuery.value = event.target.value
    activeIndex.value = -1
    isAutocompleteOpen.value = true
    void debouncedAutocomplete()
  }

  const handleArrowDown = (): void => {
    if (!searchStore.hasSuggestions) {
      return
    }

    const total = searchStore.autocompleteSuggestions.length + 1
    activeIndex.value = activeIndex.value < total - 1 ? activeIndex.value + 1 : 0
  }

  const handleArrowUp = (): void => {
    if (!searchStore.hasSuggestions) {
      return
    }

    const total = searchStore.autocompleteSuggestions.length + 1
    activeIndex.value = activeIndex.value > 0 ? activeIndex.value - 1 : total - 1
  }

  const handleEscapeKey = (): void => {
    isAutocompleteOpen.value = false

    if (searchStore.hasSuggestions) {
      searchStore.clearAutocompleteSuggestions()
      activeIndex.value = -1
      showMinLengthHint.value = false
      return
    }

    searchQuery.value = ''
    activeIndex.value = -1
    showMinLengthHint.value = false
  }

  const handleSelect = (suggestion: AutocompleteSuggestion): void => {
    searchStore.clearAutocompleteSuggestions()
    activeIndex.value = -1
    isAutocompleteOpen.value = false

    const nextQuery = `${suggestion.artist}${suggestion.album ? ` - ${suggestion.album}` : ''}`
    searchQuery.value = nextQuery

    if (suggestion.type === 'artist' && suggestion.artist) {
      void router.push({ name: 'unified-artist', query: { name: suggestion.artist } })
    } else if (suggestion.type === 'album' && suggestion.albumId) {
      void router.push({ name: 'album-detail', params: { albumId: suggestion.albumId } })
    }
  }

  const handleEnterKey = async (): Promise<void> => {
    const suggestions = searchStore.autocompleteSuggestions

    if (activeIndex.value >= 0 && activeIndex.value < suggestions.length) {
      const suggestion = suggestions[activeIndex.value]
      if (suggestion !== undefined) {
        handleSelect(suggestion)
        return
      }
    }

    if (activeIndex.value === suggestions.length && suggestions.length > 0) {
      activeIndex.value = -1
      searchStore.clearAutocompleteSuggestions()
    }

    const query = searchQuery.value.trim()
    if (query.length < 2) {
      showMinLengthHint.value = true
      return
    }

    closeAutocomplete()

    const tagId = activeTagId.value
    const nextQuery = buildSearchRouteQuery({ text: query, tagId })

    if (tagId !== undefined) {
      await router.push({ query: nextQuery })
      return
    }

    const fetchPromise = searchStore.searchFullResults(query)
    await router.push({ query: nextQuery })
    await fetchPromise
  }

  const handlePlayTrack = async (track: TrackResult): Promise<void> => {
    await playbackStore.play({
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      url: track.url,
      duration: track.duration,
      source: track.source,
      availableSources: track.availableSources,
    })
  }

  const handleNavigateArtist = (payload: {
    readonly artistId: string | null
    readonly name: string
  }): void => {
    void router.push({ name: 'unified-artist', query: { name: payload.name } })
  }

  const handleNavigateAlbum = ({ albumId }: { readonly albumId: string }): void => {
    void router.push({ name: 'album-detail', params: { albumId } })
  }

  const handleNavigateTidalAlbum = (payload: {
    readonly title: string
    readonly artist: string
    readonly coverArtUrl?: string
    readonly trackUrls: ReadonlyArray<string>
    readonly trackTitles?: ReadonlyArray<string>
  }): void => {
    void router.push({
      name: 'tidal-search-album',
      query: {
        title: payload.title,
        artist: payload.artist,
      },
      state: {
        coverArtUrl: payload.coverArtUrl ?? '',
        trackUrls: [...payload.trackUrls],
        trackTitles: [...(payload.trackTitles ?? [])],
      },
    })
  }

  const handlePlayAlbum = async (albumId: string): Promise<void> => {
    const result = await playAlbum(albumId)
    if (!result.ok) {
      return
    }
  }

  const closeAutocomplete = (): void => {
    abortControllerRef.value?.abort()
    if (loadingTimer.value !== null) {
      clearTimeout(loadingTimer.value)
      loadingTimer.value = null
    }
    showLoadingIndicator.value = false
    searchStore.clearAutocompleteSuggestions()
    activeIndex.value = -1
    showMinLengthHint.value = false
    isAutocompleteOpen.value = false
  }

  const backToSearch = async (): Promise<void> => {
    // iOS opens the keyboard only for a focus inside the tap itself, before any await.
    searchInputEl.value?.focus()
    closeAutocomplete()
    searchQuery.value = ''

    try {
      await router.replace({ query: {} })
    } finally {
      searchStore.clearFullResults()
    }
  }

  const showRadioError = (key: MessageKey): void => {
    toastStore.show({ message: i18nStore.t(key), variant: 'error' })
  }

  const dismissRadioError = (key: MessageKey): void => {
    if (toastStore.current?.message === i18nStore.t(key)) {
      toastStore.dismiss()
    }
  }

  const handlePersonalRadioStart = async (): Promise<void> => {
    personalRadioLoading.value = true
    dismissRadioError('home.personalRadioError')
    radioListenBrainzMissing.value = false
    const result = await startPersonalRadio()
    if (result === LISTENBRAINZ_NOT_CONFIGURED) {
      radioListenBrainzMissing.value = true
    } else if (result === null) {
      showRadioError('home.personalRadioError')
    }
    personalRadioLoading.value = false
  }

  const startLovedRadioMode = async (): Promise<void> => {
    lovedRadioLoading.value = true
    dismissRadioError('home.lovedRadioError')
    radioListenBrainzMissing.value = false
    const result = await startLovedRadio()
    if (result === LISTENBRAINZ_NOT_CONFIGURED) {
      radioListenBrainzMissing.value = true
    } else if (result === null) {
      showRadioError('home.lovedRadioError')
    }
    lovedRadioLoading.value = false
  }

  const focusSearchInputUnlessTouch = (): void => {
    // Focus the search input only when the primary input is not touch —
    // avoid popping the virtual keyboard on phone/tablet load, which is a bad
    // mobile UX pattern. Uses the CSS Media Queries Level 4 `pointer` feature
    // (native platform primitive for input modality) rather than viewport
    // width, since a narrow desktop browser window is still a desktop. If
    // matchMedia is unavailable in this embedding context, default to
    // treating the pointer as coarse (i.e. do NOT steal focus) — silently
    // grabbing focus is worse than not focusing.
    const hasCoarsePointer =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : true
    if (!hasCoarsePointer) {
      searchInputEl.value?.focus()
    }
  }

  onMounted(async (): Promise<void> => {
    const configResult = await getConfig()
    if (configResult.ok) {
      personalRadioEnabled.value = configResult.value.personalRadioEnabled ?? false
      globalListenBrainz.value = toGlobalListenBrainz(configResult.value)
    }

    focusSearchInputUnlessTouch()
  })

  const searchPath = route.path

  const hasSearchedFor = (text: string): boolean =>
    searchStore.searchQuery === text &&
    (searchStore.fullResults !== null ||
      searchStore.isFullResultsLoading ||
      searchStore.fullResultsError !== null)

  watch([submittedText, activeTagId], ([text = '', tagId]) => {
    // Leaving for another page changes the query before this component unmounts.
    if (route.path !== searchPath) {
      return
    }

    if (searchQuery.value.trim() !== text) {
      closeAutocomplete()
      searchQuery.value = text
    }

    if (text !== '' && tagId === undefined && !hasSearchedFor(text)) {
      loadFullResults(text)
    }
  })

  onUnmounted((): void => {
    if (abortControllerRef.value) {
      abortControllerRef.value.abort()
    }
    if (loadingTimer.value !== null) {
      clearTimeout(loadingTimer.value)
    }
  })

  const restoredText = routeQuery.value.q
  if (restoredText !== undefined) {
    searchQuery.value = restoredText
    if (activeTagId.value === undefined) {
      loadFullResults(restoredText)
    }
  }

  return {
    searchStore,
    searchQuery,
    searchInputEl,
    focusSearchInputUnlessTouch,
    showMinLengthHint,
    showLoadingIndicator,
    showAutocomplete,
    activeIndex,
    showFullResults,
    activeTagId,
    submittedText,
    selectTag,
    displayedTracks,
    displayedAlbums,
    displayedArtists,
    displayedTags,
    handleQueryChange,
    handleArrowDown,
    handleArrowUp,
    handleEscapeKey,
    handleSelect,
    handleEnterKey,
    handlePlayTrack,
    handleNavigateArtist,
    handleNavigateAlbum,
    handleNavigateTidalAlbum,
    handlePlayAlbum,
    backToSearch,
    personalRadioEnabled,
    personalRadioAvailable,
    showProfileListenBrainzHint,
    listenBrainzHintKey,
    personalRadioLoading,
    handlePersonalRadioStart,
    lovedRadioLoading,
    startLovedRadioMode,
  }
}
