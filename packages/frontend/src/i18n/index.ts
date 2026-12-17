import type { Language } from '@/types/i18n'

export type MessageKey =
  | 'settings.title'
  | 'settings.saveSuccess'
  | 'settings.languageSection'
  | 'settings.languageLabel'
  | 'settings.languageEnglish'
  | 'settings.languageGerman'
  | 'settings.saving'
  | 'settings.saveButton'
  | 'settings.runSetupAgain'
  | 'settings.discoverScanning'
  | 'settings.discoverButton'
  | 'settings.discoverNone'
  | 'settings.discoverFailed'
  | 'settings.playersButton'
  | 'settings.playersNone'
  | 'settings.playersFailed'
  | 'settings.apiKeyConfigured'
  | 'settings.fanartPlaceholderConfigured'
  | 'settings.fanartPlaceholderEmpty'
  | 'settings.discogsPlaceholderConfigured'
  | 'settings.discogsPlaceholderEmpty'
  | 'settings.listenBrainzPlaceholderConfigured'
  | 'settings.listenBrainzPlaceholderEmpty'
  | 'settings.hostLabel'
  | 'settings.portLabel'
  | 'settings.playerIdLabel'
  | 'settings.lmsMacAddress'
  | 'settings.lmsMacAddressHint'
  | 'nav.settings'
  | 'nav.primary'
  | 'nav.brandMotto'
  | 'nav.search'
  | 'nav.library'
  | 'nav.queue'
  | 'nav.back'
  | 'lms.downBanner'
  | 'connection.lost'
  | 'connection.reconnecting'
  | 'player.statusUnavailable'
  | 'player.lmsDisconnected'
  | 'player.disconnected'
  | 'home.searchPlaceholder'
  | 'home.emptyState.title'
  | 'home.emptyState.description'
  | 'home.minLengthHint'
  | 'home.recentlyAdded'
  | 'home.suggestionsOne'
  | 'home.suggestionsOther'
  | 'home.loading'
  | 'home.searching'
  | 'home.artistsSection'
  | 'home.tracksSection'
  | 'home.albumsSection'
  | 'home.viewArtist'
  | 'home.goToArtist'
  | 'home.playAlbum'
  | 'home.addAlbumToQueue'
  | 'home.addAlbumToQueueButton'
  | 'queue.title'
  | 'queue.menu'
  | 'queue.empty'
  | 'queue.clear'
  | 'queue.jumpFailed'
  | 'queue.added'
  | 'queue.addedNext'
  | 'queue.addFailed'
  | 'queue.moreOptions'
  | 'queue.playNext'
  | 'queue.addToEnd'
  | 'queue.playOnly'
  | 'queue.removed'
  | 'queue.removedCountOne'
  | 'queue.removedCountOther'
  | 'queue.undo'
  | 'queue.restoreFailed'
  | 'queue.error.action.remove'
  | 'queue.error.action.reorder'
  | 'queue.error.action.radioMode'
  | 'queue.error.action.clear'
  | 'queue.error.action.load'
  | 'library.emptyLocal'
  | 'library.emptyTidal'
  | 'library.featuredTidal'
  | 'library.noFilterMatch'
  | 'library.rescanScanning'
  | 'library.rescanStarting'
  | 'library.rescanServerError'
  | 'library.loadMore'
  | 'library.loadMoreError'
  | 'library.filterAdjustedSort'
  | 'library.filterAdjustedDecade'
  | 'library.errorLocal'
  | 'library.errorTidal'
  | 'library.sort.artistAz'
  | 'library.sort.titleAz'
  | 'library.sort.yearNewest'
  | 'library.sort.recentlyAdded'
  | 'library.searchLabel'
  | 'library.searchPlaceholder'
  | 'library.searchFormatPlaceholder'
  | 'library.genreFilterLabel'
  | 'library.genrePlaceholder'
  | 'library.unknownYear'
  | 'library.browseModeLabel'
  | 'library.browseAlbums'
  | 'library.browseArtists'
  | 'library.artistsEmpty'
  | 'library.errorArtists'
  | 'library.loadMoreArtistsError'
  | 'library.searchArtistsPlaceholder'
  | 'library.recentlyAddedCapNotice'
  | 'library.decadeScopeNotice'
  | 'library.clearFilters'
  | 'library.decadeAll'
  | 'library.decade2020s'
  | 'library.decade2010s'
  | 'library.decade2000s'
  | 'library.decade1990s'
  | 'library.decadeOlder'
  | 'library.filterSummaryNone'
  | 'library.filterSummaryAria'
  | 'library.filterSummaryFormat'
  | 'library.formatFilterLabel'
  | 'library.filterSheetTitle'
  | 'library.filterSheetClose'
  | 'library.filterSheetDone'
  | 'setup.title'
  | 'setup.next'
  | 'setup.back'
  | 'setup.skip'
  | 'setup.save'
  | 'setup.error.loadFailed'
  | 'setup.error.saveFailed'
  | 'setup.hint.connection'
  | 'setup.hint.keys'
  | 'setup.hint.fanart'
  | 'setup.hint.discogs'
  | 'setup.playerOnline'
  | 'setup.doneConnected'
  | 'setup.scan'
  | 'setup.scanning'
  | 'setup.playerTitle'
  | 'setup.hint.player'
  | 'setup.keysTitle'
  | 'setup.doneTitle'
  | 'setup.finish'
  | 'queue.loading'
  | 'queue.dragHint'
  | 'queue.dropAfter'
  | 'queue.dropBefore'
  | 'queue.dragging'
  | 'queue.dragOverlay'
  | 'queue.nowPlayingLabel'
  | 'settings.section.integration'
  | 'settings.section.experience'
  | 'settings.section.artistImagesAndTags'
  | 'settings.section.advanced'
  | 'settings.error.loadFailed'
  | 'settings.error.saveFailed'
  | 'settings.error.notSaved'
  | 'artist.enrichment.heading'
  | 'artist.enrichment.error.notFound'
  | 'artist.enrichment.error.unavailable'
  | 'album.enrichment.heading'
  | 'album.enrichment.error.notFound'
  | 'album.enrichment.error.unavailable'
  | 'album.trackCountOne'
  | 'album.trackCountOther'
  // Both the album and the artist view print the same listener stat line, so the
  // two share one key set rather than keeping wordings that can drift apart.
  | 'enrichment.listenersOne'
  | 'enrichment.listenersOther'
  | 'enrichment.playsOne'
  | 'enrichment.playsOther'
  | 'album.errorNotFoundTitle'
  | 'album.errorNotFoundMessage'
  | 'nowPlaying.emptyTitle'
  | 'nowPlaying.emptySubtitle'
  | 'nowPlaying.upNext'
  | 'nowPlaying.queueEmpty'
  | 'nowPlaying.viewFullQueue'
  | 'nowPlaying.title'
  | 'nowPlaying.playingBadge'
  | 'nowPlaying.pausedBadge'
  | 'nowPlaying.shuffle.off'
  | 'nowPlaying.shuffle.songs'
  | 'nowPlaying.shuffle.albums'
  | 'nowPlaying.repeat.off'
  | 'nowPlaying.repeat.track'
  | 'nowPlaying.repeat.playlist'
  | 'artist.errorNotFoundMessage'
  | 'artist.errorServerMessage'
  | 'artist.localEmpty'
  | 'artist.topTracksHeading'
  | 'artist.sortLabel'
  | 'artist.sort.year'
  | 'artist.sort.popularity'
  | 'artist.sort.title'
  | 'artist.similarHeading'
  | 'artist.similarInLibrarySr'
  | 'artist.similarMatch'
  | 'queue.radioModeToggle'
  | 'queue.radioModeSeparator'
  | 'queue.updating'
  | 'home.tidalUnavailable'
  | 'common.tryAgain'
  | 'queue.selectMode'
  | 'queue.cancelSelect'
  | 'queue.removeSelected'
  | 'queue.removeTrack'
  | 'queue.reorderTrack'
  | 'queue.selectAll'
  | 'queue.clearConfirm'
  | 'artist.addAllTopTracksToQueue'
  | 'artist.startRadio'
  | 'artist.radioStarting'
  | 'artist.radioError'
  | 'artist.genreRadioError'
  | 'search.clear'
  | 'search.genreRadioFor'
  | 'search.genreRadioSearching'
  | 'search.tagsSection'
  | 'search.tagAlbumCountOne'
  | 'search.tagAlbumCountOther'
  | 'tags.loadMore'
  | 'tags.emptyTitle'
  | 'tags.emptyDescription'
  | 'tags.errorDiscogs'
  | 'tags.errorDiscogsConfig'
  | 'tags.errorGeneric'
  | 'settings.personalRadio'
  | 'settings.personalRadioHint'
  | 'settings.scrobbling'
  | 'settings.scrobblingHint'
  | 'settings.listeningSection'
  | 'settings.discoverySlider'
  | 'settings.discoveryComfort'
  | 'settings.discoveryNew'
  | 'home.radioHeading'
  | 'home.personalRadio'
  | 'home.personalRadioDescription'
  | 'home.personalRadioStarting'
  | 'home.personalRadioError'
  | 'home.lovedRadio'
  | 'home.lovedRadioDescription'
  | 'home.lovedRadioStarting'
  | 'home.lovedRadioError'
  | 'sleepTimer.label'
  | 'sleepTimer.off'
  | 'sleepTimer.min15'
  | 'sleepTimer.min30'
  | 'sleepTimer.min45'
  | 'sleepTimer.min60'
  | 'playlists.title'
  | 'playlists.namePlaceholder'
  | 'playlists.save'
  | 'playlists.loadAria'
  | 'playlists.deleteConfirm'
  | 'playlists.deleteAria'
  | 'playlists.deleteConfirmAria'
  | 'playlists.renameAria'
  | 'playlists.renameInputAria'
  | 'playlists.renameConfirm'
  | 'playlists.renameCancel'
  | 'playlists.empty'
  | 'playlists.error'
  | 'playlists.errorNoPlaylistDir'
  | 'playlists.errorPlaylistGone'
  | 'playlists.tracksShowAria'
  | 'playlists.tracksHideAria'
  | 'playlists.tracksLoading'
  | 'playlists.tracksEmpty'
  | 'playlists.tracksMore'
  | 'playlists.trackRemoveAria'
  | 'playlists.tidal.heading'
  | 'playlists.tidal.loading'
  | 'playlists.tidal.empty'
  | 'playlists.tidal.error'
  | 'playlists.tidal.playAria'
  | 'playlists.tidal.playPendingAria'
  | 'playlists.tidal.tracksShowAria'
  | 'playlists.tidal.tracksHideAria'
  | 'playlists.tidal.tracksLoading'
  | 'playlists.tidal.tracksEmpty'
  | 'playlists.tidal.tracksMore'
  | 'playlists.tidal.trackCount'
  | 'playlists.import.heading'
  | 'playlists.import.placeholder'
  | 'playlists.import.textAria'
  | 'playlists.import.hint'
  | 'playlists.import.submit'
  | 'playlists.import.running'
  | 'playlists.import.result'
  | 'playlists.import.skipped'
  | 'playlists.import.missingToggle'
  | 'playlists.import.missingHide'
  | 'playlists.import.empty'
  | 'playlists.import.resultNoneResolved'
  | 'playlists.import.truncated'
  | 'playlists.import.error'
  | 'playlists.import.sourceLegend'
  | 'playlists.import.sourcePaste'
  | 'playlists.import.sourceDiscovery'
  | 'playlists.import.discoveryKindLabel'
  | 'playlists.import.discoveryKindTopTracks'
  | 'playlists.import.discoveryKindLoved'
  | 'playlists.import.discoveryKindTag'
  | 'playlists.import.discoveryKindArtist'
  | 'playlists.import.discoveryKindRecommended'
  | 'playlists.import.discoveryPeriodLabel'
  | 'playlists.import.discoveryPeriod7day'
  | 'playlists.import.discoveryPeriod1month'
  | 'playlists.import.discoveryPeriod12month'
  | 'playlists.import.discoveryPeriodOverall'
  | 'playlists.import.discoveryTagLabel'
  | 'playlists.import.discoveryTagPlaceholder'
  | 'playlists.import.discoveryArtistLabel'
  | 'playlists.import.discoveryArtistPlaceholder'
  | 'playlists.import.discoveryLimitLabel'
  | 'playlists.import.saveToggle'
  | 'playlists.import.saveNameLabel'
  | 'playlists.import.saveNamePlaceholder'
  | 'playlists.import.estimate'
  | 'playlists.import.resultPlaying'
  | 'playlists.import.resultSaved'
  | 'playlists.import.errorDiscoveryNotConfigured'
  | 'playlists.import.errorDiscoveryUnavailable'
  | 'library.sourceLocal'
  | 'library.sourceTidal'
  | 'artist.localHeading'
  | 'artist.tidalHeading'
  | 'artist.singlesHeading'
  | 'artist.compilationsHeading'
  | 'album.titleFallback'
  | 'nowPlaying.dismissError'
  | 'nowPlaying.lmsConnecting'
  | 'source.local'
  | 'source.qobuz'
  | 'source.tidal'
  | 'source.unknown'
  | 'source.alsoAvailable'
  | 'source.tooltip.local'
  | 'source.tooltip.qobuz'
  | 'source.tooltip.tidal'
  | 'source.tooltip.unknown'
  | 'settings.fanartKeyLabel'
  | 'settings.discogsTokenLabel'
  | 'settings.discogsTokenHint'
  | 'settings.listenBrainzUsernameLabel'
  | 'settings.listenBrainzTokenLabel'
  | 'settings.listenBrainzTokenHint'
  | 'user.selectTitle'
  | 'settings.listenBrainzGlobalHint'
  | 'settings.profilesSection'
  | 'settings.profilesHint'
  | 'settings.profileNameLabel'
  | 'settings.profileListenBrainzUsernameLabel'
  | 'settings.profileListenBrainzTokenLabel'
  | 'settings.profileTokenSet'
  | 'settings.profileTokenClear'
  | 'settings.profileSave'
  | 'settings.profileSaved'
  | 'settings.profileNoListenBrainz'
  | 'settings.profileNoListenBrainzToken'
  | 'settings.profileUsesGlobalListenBrainz'
  | 'settings.profileThisIsMe'
  | 'settings.profileDelete'
  | 'settings.profileDeleteConfirm'
  | 'settings.profileAddLabel'
  | 'settings.profileAddButton'
  | 'settings.profileActionError'
  | 'settings.scrobbleTarget'
  | 'settings.scrobbleTargetNone'
  | 'setup.fanartKeyLabel'
  | 'setup.fanartKeyPlaceholder'
  | 'setup.discogsTokenPlaceholder'
  | 'library.sourceTabsLabel'
  | 'library.sortOrderLabel'
  | 'library.decadeFilterLabel'
  | 'library.gridView'
  | 'library.listView'
  | 'library.rescanAriaIdle'
  | 'library.rescanAriaScanning'
  | 'queue.trackListLabel'
  | 'queue.radioBoundaryLabel'
  | 'queue.selectTrack'
  | 'nowPlaying.regionLabel'
  | 'nowPlaying.trackAnnouncement'
  | 'nowPlaying.pausedAnnouncement'
  | 'nowPlaying.errorAnnouncement'
  | 'nowPlaying.queuePreviewLabel'
  | 'nowPlaying.queuedTracksLabel'
  | 'nowPlaying.goToArtist'
  | 'nowPlaying.goToAlbum'
  | 'nowPlaying.loveTrack'
  | 'nowPlaying.unloveTrack'
  | 'nowPlaying.volumeControl'
  | 'nowPlaying.volumeSlider'
  | 'nowPlaying.mute'
  | 'nowPlaying.unmute'
  | 'home.resultsListLabel'
  | 'home.autocompleteLabel'
  | 'home.searchForQuery'
  | 'home.playAlbumAria'
  | 'home.goToArtistAria'
  | 'nowPlaying.play'
  | 'nowPlaying.pause'
  | 'nowPlaying.skipPrevious'
  | 'nowPlaying.skipNext'
  | 'nowPlaying.playbackTime'
  | 'nowPlaying.playbackPosition'
  | 'requestError.message'
  | 'nowPlaying.error.action.play'
  | 'nowPlaying.error.action.next'
  | 'nowPlaying.error.action.previous'
  | 'nowPlaying.error.action.pause'
  | 'nowPlaying.error.action.resume'
  | 'nowPlaying.error.action.volume'
  | 'nowPlaying.error.action.seek'
  | 'nowPlaying.error.action.time'
  | 'nowPlaying.error.action.shuffle'
  | 'nowPlaying.error.action.repeat'
  | 'requestError.reason.timeout'
  | 'requestError.reason.network'
  | 'requestError.reason.unreachable'
  | 'requestError.reason.failed'
  | 'requestError.reason.invalidRequest'
  | 'requestError.reason.cancelled'
  | 'requestError.reason.retry'
  | 'nowPlaying.error.volumeRange'
  | 'nowPlaying.error.seekDurationUnknown'
  | 'nowPlaying.error.seekOutOfRange'
  | 'quality.ariaLabel'
  | 'quality.ariaLabelLossless'
  | 'quality.sourceAriaLabel'

export const messages: Record<Language, Record<MessageKey, string>> = {
  en: {
    'settings.title': 'Settings',
    'settings.saveSuccess': 'Settings saved',
    'settings.languageSection': 'Language',
    'settings.languageLabel': 'Interface language',
    'settings.languageEnglish': 'English',
    'settings.languageGerman': 'German',
    'settings.saving': 'Saving…',
    'settings.saveButton': 'Save settings',
    'settings.runSetupAgain': 'Run setup wizard again',
    'settings.discoverScanning': 'Scanning…',
    'settings.discoverButton': 'Discover',
    'settings.discoverNone': 'No LMS servers found on the network.',
    'settings.discoverFailed': 'Server discovery failed.',
    'settings.playersButton': 'List players',
    'settings.playersNone': 'No players found on this server.',
    'settings.playersFailed': 'Could not connect to LMS at {host}:{port}.',
    'settings.apiKeyConfigured': 'configured',
    'settings.fanartPlaceholderConfigured': 'Enter new key to replace',
    'settings.fanartPlaceholderEmpty': 'Optional — enables artist hero images',
    'settings.discogsPlaceholderConfigured': 'Enter new token to replace',
    'settings.discogsPlaceholderEmpty': 'Optional — raises the rate limit for tag imports',
    'settings.listenBrainzPlaceholderConfigured': 'Enter new token to replace',
    'settings.listenBrainzPlaceholderEmpty': 'Paste your ListenBrainz user token',
    'settings.hostLabel': 'LMS Host',
    'settings.portLabel': 'Port',
    'settings.playerIdLabel': 'Player ID',
    'settings.lmsMacAddress': 'LMS MAC address (wake-on-LAN)',
    'settings.lmsMacAddressHint':
      'Sent as a wake-up packet when you open the app, so a sleeping server starts up.',
    'nav.settings': 'Settings',
    'nav.primary': 'Primary',
    'nav.brandMotto': 'Focus on the music',
    'nav.search': 'Search',
    'nav.library': 'Library',
    'nav.queue': 'Queue',
    'nav.back': 'Back',
    'lms.downBanner': 'LMS server unreachable — trying to wake it…',
    'connection.lost': 'Connection to server lost — reconnecting…',
    'connection.reconnecting': 'Reconnecting to server…',
    'player.statusUnavailable':
      'Speaker is not answering — the music server is reachable, so check the speaker',
    'player.lmsDisconnected': 'Cannot connect to music server',
    'player.disconnected': 'Speaker lost connection to server',
    'home.searchPlaceholder': 'Search albums, artists or tracks…',
    'home.emptyState.title': 'Nothing here yet',
    'home.emptyState.description': 'Start a search to find music in your library.',
    'home.recentlyAdded': 'Recently added',
    'home.minLengthHint': 'Type at least 2 characters to see suggestions.',
    'home.suggestionsOne': '{count} suggestion',
    'home.suggestionsOther': '{count} suggestions',
    'home.loading': 'Loading…',
    'home.searching': 'Searching…',
    'home.artistsSection': 'Artists',
    'home.tracksSection': 'Tracks',
    'home.albumsSection': 'Albums',
    'home.viewArtist': 'View artist {name}',
    'home.goToArtist': 'Go to artist',
    'home.playAlbum': 'Play album',
    'home.addAlbumToQueue': 'Add album {title} to queue',
    'home.addAlbumToQueueButton': 'Queue',
    'queue.title': 'Queue',
    'queue.menu': 'Queue options',
    'queue.empty': 'Your queue is currently empty.',
    'queue.clear': 'Clear queue',
    'queue.jumpFailed': 'Failed to jump to track',
    'queue.added': 'Added to queue',
    'queue.addedNext': 'Plays next',
    'queue.addFailed': 'Could not add to queue',
    'queue.moreOptions': 'More options for {title}',
    'queue.playNext': 'Play next',
    'queue.addToEnd': 'Add to end of queue',
    'queue.playOnly': 'Play only this track',
    'queue.removed': 'Removed from queue',
    'queue.removedCountOne': '{count} track removed',
    'queue.removedCountOther': '{count} tracks removed',
    'queue.undo': 'Undo',
    'queue.restoreFailed': 'Could not restore track',
    'queue.error.action.remove': 'Remove',
    'queue.error.action.reorder': 'Move',
    'queue.error.action.radioMode': 'Radio mode',
    'queue.error.action.clear': 'Clear',
    'queue.error.action.load': 'Load',
    'queue.loading': 'Loading queue…',
    'library.emptyLocal': 'No albums found in your library',
    'library.emptyTidal': 'No albums found in your Tidal library',
    'library.featuredTidal': 'New on Tidal',
    'library.noFilterMatch': 'No albums match the current filters',
    'library.rescanScanning': 'Scanning…',
    'library.rescanStarting': 'Starting scan…',
    'library.rescanServerError': 'Could not reach music server',
    'library.loadMore': 'Load more',
    'library.loadMoreError': 'Could not load more albums',
    'library.filterAdjustedSort': 'Sorted by artist — "Recently added" ignores decades',
    'library.filterAdjustedDecade':
      'Decade filter cleared — "Recently added" covers the whole library',
    'library.errorLocal': 'Unable to load library',
    'library.errorTidal': 'Could not load Tidal albums',
    'library.sort.artistAz': 'Artist A–Z',
    'library.sort.titleAz': 'Album A–Z',
    'library.sort.yearNewest': 'Newest',
    'library.sort.recentlyAdded': 'Recently added',
    'library.searchLabel': 'Search the library',
    'library.searchPlaceholder': 'Search albums and artists',
    'library.searchFormatPlaceholder': 'Search in {format}',
    'library.genreFilterLabel': 'Filter by genre',
    'library.genrePlaceholder': 'Find a genre',
    'library.unknownYear': 'Year unknown',
    'library.browseModeLabel': 'Browse by',
    'library.browseAlbums': 'Albums',
    'library.browseArtists': 'Artists',
    'library.artistsEmpty': 'No artists found',
    'library.errorArtists': 'Unable to load artists',
    'library.loadMoreArtistsError': 'Could not load more artists',
    'library.searchArtistsPlaceholder': 'Search artists',
    'library.recentlyAddedCapNotice':
      'End of the list — LMS reports at most the 100 most recently added albums.',
    'library.decadeScopeNotice':
      'Inside a decade the server orders by year first, then by {sort}. Albums without a release year belong to no decade and show up only without a decade filter.',
    'library.clearFilters': 'Clear all filters',
    'library.decadeAll': 'All years',
    'library.decade2020s': '2020s',
    'library.decade2010s': '2010s',
    'library.decade2000s': '2000s',
    'library.decade1990s': '90s',
    'library.decadeOlder': 'Older',
    'library.filterSummaryNone': 'All albums',
    'library.filterSummaryAria': 'Sort and filter: {filters}',
    'library.filterSummaryFormat': 'Format: {format}',
    'library.formatFilterLabel': 'Format',
    'library.filterSheetTitle': 'Sort & filter',
    'library.filterSheetClose': 'Close sort and filter',
    'library.filterSheetDone': 'Show albums',
    'queue.dragHint': 'Drag a row, then release on the highlighted insertion target.',
    'queue.dropAfter': 'Release to move after this track.',
    'queue.dropBefore': 'Release to move before this track.',
    'queue.dragging': 'Dragging this row… release on a highlighted target.',
    'queue.dragOverlay': 'Moving track',
    'queue.nowPlayingLabel': 'Now Playing',
    'setup.title': 'Initial setup',
    'setup.next': 'Next',
    'setup.back': 'Back',
    'setup.skip': 'Skip for now',
    'setup.save': 'Save configuration',
    'setup.error.loadFailed': 'The configuration could not be loaded.',
    'setup.error.saveFailed': 'Saving the configuration failed.',
    'setup.hint.connection': 'Use the host and port of your Lyrion Music Server.',
    'setup.hint.keys': 'API keys are optional but improve artwork and scrobbling.',
    'setup.hint.fanart': 'Free. Log in to Fanart.tv and copy your personal API key from ',
    'setup.hint.discogs':
      'Free. Enables browsing albums by tag and fills in artist and album texts Wikipedia lacks. Generate a personal access token at ',
    'setup.playerOnline': 'online',
    'setup.doneConnected': 'Signalform is connected to {host} · {player}.',
    'setup.scan': 'Search for servers',
    'setup.scanning': 'Searching…',
    'setup.playerTitle': 'Choose a player',
    'setup.hint.player': 'Signalform controls this player.',
    'setup.keysTitle': 'API keys',
    'setup.doneTitle': 'All set',
    'setup.finish': 'Start listening',
    'settings.section.integration': 'Music server',
    'settings.section.experience': 'Player',
    'settings.section.artistImagesAndTags': 'Artist images & tags',
    'settings.section.advanced': 'Advanced',
    'settings.error.loadFailed': 'Settings could not be loaded.',
    'settings.error.saveFailed': 'Saving settings failed.',
    'settings.error.notSaved': '{setting}: not saved',
    'artist.enrichment.heading': 'Artist biography',
    'artist.enrichment.error.notFound': 'No additional artist information is available.',
    'artist.enrichment.error.unavailable': 'Artist information is currently unavailable.',
    'album.enrichment.heading': 'Album notes',
    'album.enrichment.error.notFound': 'No additional album information is available.',
    'album.enrichment.error.unavailable': 'Album information is currently unavailable.',
    'album.trackCountOne': '{count} track',
    'album.trackCountOther': '{count} tracks',
    'enrichment.listenersOne': '{count} listener',
    'enrichment.listenersOther': '{count} listeners',
    'enrichment.playsOne': '{count} play',
    'enrichment.playsOther': '{count} plays',
    'album.errorNotFoundTitle': 'Album not found',
    'album.errorNotFoundMessage': 'This album is not available.',
    'nowPlaying.emptyTitle': 'No track playing',
    'nowPlaying.emptySubtitle': 'Search and play music to see it here',
    'nowPlaying.upNext': 'Up Next',
    'nowPlaying.queueEmpty': 'Queue is empty',
    'nowPlaying.viewFullQueue': 'View Full Queue',
    'nowPlaying.title': 'Now Playing',
    'nowPlaying.playingBadge': 'Now Playing',
    'nowPlaying.pausedBadge': 'Paused',
    'nowPlaying.shuffle.off': 'Shuffle off',
    'nowPlaying.shuffle.songs': 'Shuffle songs',
    'nowPlaying.shuffle.albums': 'Shuffle albums',
    'nowPlaying.repeat.off': 'Repeat off',
    'nowPlaying.repeat.track': 'Repeat track',
    'nowPlaying.repeat.playlist': 'Repeat queue',
    'artist.errorNotFoundMessage': 'No albums were found for this artist.',
    'artist.errorServerMessage': 'There was a problem loading this artist.',
    'artist.localEmpty': 'No albums found for {name}',
    'artist.topTracksHeading': 'Top tracks',
    'artist.sortLabel': 'Sort',
    'artist.sort.year': 'Year',
    'artist.sort.popularity': 'Popular',
    'artist.sort.title': 'A-Z',
    'artist.similarHeading': 'You might also like',
    'artist.similarInLibrarySr': 'In library',
    'artist.similarMatch': '{percent}% match',
    'queue.radioModeToggle': 'Radio',
    'queue.radioModeSeparator': '— Radio Mode —',
    'queue.updating': 'Updating queue…',
    'home.tidalUnavailable': 'Tidal is currently unavailable. Only local results are shown.',
    'common.tryAgain': 'Try Again',
    'queue.selectMode': 'Select',
    'queue.cancelSelect': 'Cancel',
    'queue.removeSelected': 'Remove selected',
    'queue.removeTrack': 'Remove {title} from queue',
    'queue.reorderTrack': 'Reorder {title}',
    'queue.selectAll': 'Select all',
    'queue.clearConfirm': 'Clear?',
    'artist.addAllTopTracksToQueue': 'Add all to queue',
    'artist.startRadio': 'Artist Radio',
    'artist.radioStarting': 'Starting radio…',
    'artist.radioError': 'Could not start radio',
    'artist.genreRadioError': 'Could not start radio',
    'search.clear': 'Clear search',
    'search.genreRadioFor': 'Start "{name}" radio',
    'search.genreRadioSearching': 'Searching…',
    'search.tagsSection': 'Tags',
    'search.tagAlbumCountOne': '{count} album',
    'search.tagAlbumCountOther': '{count} albums',
    'tags.loadMore': 'Load more',
    'tags.emptyTitle': 'No albums found',
    'tags.emptyDescription': 'Discogs has no candidates for this tag.',
    'tags.errorDiscogs': 'Discogs is unreachable — please try again.',
    'tags.errorDiscogsConfig': 'Add a Discogs token in Settings to load albums.',
    'tags.errorGeneric': 'This could not be loaded — please try again.',
    'settings.personalRadio': 'Personal Radio',
    'settings.personalRadioHint': 'Plays music based on your ListenBrainz listening history.',
    'settings.scrobbling': 'Scrobbling',
    'settings.scrobblingHint': 'Sends plays to your ListenBrainz profile. Requires a token.',
    'settings.listeningSection': 'ListenBrainz',
    'settings.discoverySlider': 'Comfort ↔ Discovery',
    'settings.discoveryComfort': 'Only familiar',
    'settings.discoveryNew': 'Only new',
    'home.radioHeading': 'Radio',
    'home.personalRadio': 'Personal Radio',
    'home.personalRadioDescription': 'Music that fits what you listen to',
    'home.personalRadioStarting': 'Starting…',
    'home.personalRadioError': 'Could not start Personal Radio',
    'home.lovedRadio': 'Loved Tracks Radio',
    'home.lovedRadioDescription': 'Your loved tracks in random order',
    'home.lovedRadioStarting': 'Starting…',
    'home.lovedRadioError': 'Could not start Loved Tracks Radio',
    'sleepTimer.label': 'Sleep timer',
    'sleepTimer.off': 'Off',
    'sleepTimer.min15': '15 min',
    'sleepTimer.min30': '30 min',
    'sleepTimer.min45': '45 min',
    'sleepTimer.min60': '60 min',
    'playlists.title': 'Playlists',
    'playlists.namePlaceholder': 'Playlist name',
    'playlists.save': 'Save queue',
    'playlists.loadAria': 'Load playlist {name}',
    'playlists.deleteConfirm': 'Tap again to delete',
    'playlists.deleteAria': 'Delete playlist {name}',
    'playlists.deleteConfirmAria': 'Tap again to delete playlist {name}',
    'playlists.renameAria': 'Rename playlist {name}',
    'playlists.renameInputAria': 'New name for playlist {name}',
    'playlists.renameConfirm': 'Save name',
    'playlists.renameCancel': 'Cancel',
    'playlists.empty': 'No saved playlists yet',
    'playlists.error': 'Something went wrong. Please try again.',
    'playlists.errorNoPlaylistDir':
      'Lyrion Music Server has no playlist folder configured, so it cannot save playlists. Set a playlist folder in the LMS settings.',
    'playlists.errorPlaylistGone':
      'This playlist no longer exists on Lyrion Music Server. Your list was out of date.',
    'playlists.tracksShowAria': 'Show tracks of playlist {name}',
    'playlists.tracksHideAria': 'Hide tracks of playlist {name}',
    'playlists.tracksLoading': 'Loading tracks…',
    'playlists.tracksEmpty': 'This playlist has no tracks',
    'playlists.tracksMore': 'Show more tracks',
    'playlists.trackRemoveAria': 'Remove {title} from playlist {name}',
    'playlists.tidal.heading': 'On Tidal',
    'playlists.tidal.loading': 'Loading Tidal playlists…',
    'playlists.tidal.empty': 'No Tidal playlists found',
    'playlists.tidal.error': 'Tidal playlists could not be loaded.',
    'playlists.tidal.playAria': 'Play Tidal playlist {name}',
    'playlists.tidal.playPendingAria': 'Starting Tidal playlist {name}',
    'playlists.tidal.tracksShowAria': 'Show tracks of Tidal playlist {name}',
    'playlists.tidal.tracksHideAria': 'Hide tracks of Tidal playlist {name}',
    'playlists.tidal.tracksLoading': 'Loading tracks…',
    'playlists.tidal.tracksEmpty': 'This playlist has no tracks',
    'playlists.tidal.tracksMore': 'Show more tracks',
    'playlists.tidal.trackCount': '{count} tracks',
    'playlists.import.heading': 'Build a playlist',
    'playlists.import.placeholder': 'Led Zeppelin - Stairway to Heaven',
    'playlists.import.textAria': 'Track list to import',
    'playlists.import.hint':
      'One track per line — "Artist - Title". CSV exports work too: Exportify for Spotify, TuneMyMusic for Apple or YouTube Music.',
    'playlists.import.submit': 'Find & play',
    'playlists.import.running': 'Searching…',
    'playlists.import.result': '{imported} of {total} tracks found',
    'playlists.import.skipped': '{count} lines could not be read',
    'playlists.import.missingToggle': 'Show {count} tracks that were not found',
    'playlists.import.missingHide': 'Hide the tracks that were not found',
    'playlists.import.empty': 'No tracks could be read from this text.',
    'playlists.import.resultNoneResolved': 'None of these tracks are in your library or on Tidal.',
    'playlists.import.truncated': 'Only the first {limit} tracks will be imported.',
    'playlists.import.error': 'The import failed. Please try again.',
    'playlists.import.sourceLegend': 'Where the tracks come from',
    'playlists.import.sourcePaste': 'Paste a list',
    'playlists.import.sourceDiscovery': 'Discover',
    'playlists.import.discoveryKindLabel': 'Source',
    'playlists.import.discoveryKindTopTracks': 'My top tracks',
    'playlists.import.discoveryKindLoved': 'My loved tracks',
    'playlists.import.discoveryKindTag': 'Top tracks for a tag',
    'playlists.import.discoveryKindArtist': 'Top tracks by an artist',
    'playlists.import.discoveryKindRecommended': 'Recommended for me',
    'playlists.import.discoveryPeriodLabel': 'Period',
    'playlists.import.discoveryPeriod7day': 'Last 7 days',
    'playlists.import.discoveryPeriod1month': 'Last month',
    'playlists.import.discoveryPeriod12month': 'Last 12 months',
    'playlists.import.discoveryPeriodOverall': 'All time',
    'playlists.import.discoveryTagLabel': 'Tag',
    'playlists.import.discoveryTagPlaceholder': 'krautrock',
    'playlists.import.discoveryArtistLabel': 'Artist',
    'playlists.import.discoveryArtistPlaceholder': 'Radiohead',
    'playlists.import.discoveryLimitLabel': 'How many tracks',
    'playlists.import.saveToggle': 'Also save as a playlist',
    'playlists.import.saveNameLabel': 'Playlist name',
    'playlists.import.saveNamePlaceholder': 'Road trip',
    'playlists.import.estimate':
      'Searching {count} tracks — this can take up to {seconds} seconds.',
    'playlists.import.resultPlaying': 'Playing now.',
    'playlists.import.resultSaved': 'Saved as playlist {name}.',
    'playlists.import.errorDiscoveryNotConfigured':
      'ListenBrainz is not set up. Add your ListenBrainz username in Settings.',
    'playlists.import.errorDiscoveryUnavailable':
      'Suggestions could not be loaded. Please try again.',
    'library.sourceLocal': 'Local',
    'library.sourceTidal': 'Tidal',
    'artist.localHeading': 'In your library',
    'artist.tidalHeading': 'On Tidal',
    'artist.singlesHeading': 'Singles & EPs',
    'artist.compilationsHeading': 'Compilations',
    'album.titleFallback': 'Album',
    'nowPlaying.dismissError': 'Dismiss',
    'nowPlaying.lmsConnecting': 'Connecting…',
    'source.local': 'Local',
    'source.qobuz': 'Qobuz',
    'source.tidal': 'Tidal',
    'source.unknown': 'Unknown',
    'source.alsoAvailable': 'Also available on: {sources}',
    'source.tooltip.local': 'Playing from Local library',
    'source.tooltip.qobuz': 'Streaming from Qobuz',
    'source.tooltip.tidal': 'Streaming from Tidal',
    'source.tooltip.unknown': 'Source unknown',
    'settings.fanartKeyLabel': 'Fanart.tv API Key',
    'settings.discogsTokenLabel': 'Discogs Token',
    'settings.discogsTokenHint': 'Optional. Increases the rate limit for tag imports.',
    'settings.listenBrainzUsernameLabel': 'ListenBrainz Username',
    'settings.listenBrainzTokenLabel': 'ListenBrainz Token',
    'settings.listenBrainzTokenHint': 'Find your user token at listenbrainz.org/settings.',
    'user.selectTitle': 'Who are you?',
    'settings.listenBrainzGlobalHint':
      'Shared account: used for discovery, and for scrobbling, loves and personal radio while there is at most one profile.',
    'settings.profilesSection': 'Profiles',
    'settings.profilesHint':
      'With two or more profiles, each profile scrobbles, loves and plays personal radio with its own ListenBrainz account.',
    'settings.profileNameLabel': 'Name',
    'settings.profileListenBrainzUsernameLabel': 'ListenBrainz username',
    'settings.profileListenBrainzTokenLabel': 'ListenBrainz token',
    'settings.profileTokenSet': 'token set',
    'settings.profileTokenClear': 'Remove token',
    'settings.profileSave': 'Save profile',
    'settings.profileSaved': 'Profile saved',
    'settings.profileNoListenBrainz':
      'No ListenBrainz account for this profile. Plays are not scrobbled, and loves and personal radio are unavailable.',
    'settings.profileNoListenBrainzToken':
      'No ListenBrainz token for this profile. Plays are not scrobbled, and loves are unavailable.',
    'settings.profileUsesGlobalListenBrainz':
      'Uses the shared ListenBrainz account from the ListenBrainz section.',
    'settings.profileThisIsMe': 'This is me',
    'settings.profileDelete': 'Delete profile',
    'settings.profileDeleteConfirm': 'Delete?',
    'settings.profileAddLabel': 'New profile',
    'settings.profileAddButton': 'Add profile',
    'settings.profileActionError': 'Could not update profiles. Please try again.',
    'settings.scrobbleTarget': 'Currently scrobbling to',
    'settings.scrobbleTargetNone': 'Nobody is being scrobbled right now.',
    'setup.fanartKeyLabel': 'Fanart.tv API key',
    'setup.fanartKeyPlaceholder': 'Optional — enables artist hero images',
    'setup.discogsTokenPlaceholder': 'Optional — enables browsing albums by tag',
    'library.sourceTabsLabel': 'Music source',
    'library.sortOrderLabel': 'Sort order',
    'library.decadeFilterLabel': 'Filter by decade',
    'library.gridView': 'Grid view',
    'library.listView': 'List view',
    'library.rescanAriaIdle': 'Refresh local library',
    'library.rescanAriaScanning': 'Scanning library…',
    'queue.trackListLabel': 'Queue tracks',
    'queue.radioBoundaryLabel': 'Radio mode starts here',
    'queue.selectTrack': 'Select {title}',
    'nowPlaying.regionLabel': 'Now Playing',
    'nowPlaying.trackAnnouncement': 'Now playing: {title} by {name}',
    'nowPlaying.pausedAnnouncement': 'Paused: {title}',
    'nowPlaying.errorAnnouncement': 'Error: {message}',
    'nowPlaying.queuePreviewLabel': 'Upcoming tracks',
    'nowPlaying.queuedTracksLabel': 'Queued tracks',
    'nowPlaying.goToArtist': 'Go to {name} page',
    'nowPlaying.goToAlbum': 'Go to {title} page',
    'nowPlaying.loveTrack': 'Like track',
    'nowPlaying.unloveTrack': 'Remove like',
    'nowPlaying.volumeControl': 'Volume control',
    'nowPlaying.volumeSlider': 'Volume slider',
    'nowPlaying.mute': 'Mute',
    'nowPlaying.unmute': 'Unmute',
    'home.resultsListLabel': 'Search results',
    'home.autocompleteLabel': 'Autocomplete suggestions',
    'home.searchForQuery': 'Search for {query}',
    'home.playAlbumAria': 'Play album {title}',
    'home.goToArtistAria': 'Go to artist {name}',
    'nowPlaying.play': 'Play',
    'nowPlaying.pause': 'Pause',
    'nowPlaying.skipPrevious': 'Skip to previous track',
    'nowPlaying.skipNext': 'Skip to next track',
    'nowPlaying.playbackTime': 'Playback time: {time}',
    'nowPlaying.playbackPosition': 'Playback position: {time}',
    'requestError.message': '{action}: {reason}',
    'nowPlaying.error.action.play': 'Play',
    'nowPlaying.error.action.next': 'Next',
    'nowPlaying.error.action.previous': 'Previous',
    'nowPlaying.error.action.pause': 'Pause',
    'nowPlaying.error.action.resume': 'Resume',
    'nowPlaying.error.action.volume': 'Volume',
    'nowPlaying.error.action.seek': 'Seek',
    'nowPlaying.error.action.time': 'Position',
    'nowPlaying.error.action.shuffle': 'Shuffle',
    'nowPlaying.error.action.repeat': 'Repeat',
    'requestError.reason.timeout': 'server not responding',
    'requestError.reason.network': 'no connection',
    'requestError.reason.unreachable': 'server not reachable',
    'requestError.reason.failed': 'failed',
    'requestError.reason.invalidRequest': 'invalid request',
    'requestError.reason.cancelled': 'cancelled',
    'requestError.reason.retry': 'try again',
    'nowPlaying.error.volumeRange': 'Volume: must be 0 to 100',
    'nowPlaying.error.seekDurationUnknown': 'Seek: track length unknown',
    'nowPlaying.error.seekOutOfRange': 'Seek: position outside the track',
    'quality.ariaLabel': 'Quality: {quality}',
    'quality.ariaLabelLossless': 'Quality: {quality} (lossless)',
    'quality.sourceAriaLabel': 'Source: {source}',
  },
  de: {
    'settings.title': 'Einstellungen',
    'settings.saveSuccess': 'Einstellungen gespeichert',
    'settings.languageSection': 'Sprache',
    'settings.languageLabel': 'Interface-Sprache',
    'settings.languageEnglish': 'Englisch',
    'settings.languageGerman': 'Deutsch',
    'settings.saving': 'Speichern…',
    'settings.saveButton': 'Einstellungen speichern',
    'settings.runSetupAgain': 'Setup-Assistent erneut ausführen',
    'settings.discoverScanning': 'Netzwerk wird durchsucht…',
    'settings.discoverButton': 'Server suchen',
    'settings.discoverNone': 'Keine LMS-Server im Netzwerk gefunden.',
    'settings.discoverFailed': 'Server-Suche ist fehlgeschlagen.',
    'settings.playersButton': 'Player auflisten',
    'settings.playersNone': 'Keine Player auf diesem Server gefunden.',
    'settings.playersFailed': 'Verbindung zum LMS unter {host}:{port} nicht möglich.',
    'settings.apiKeyConfigured': 'hinterlegt',
    'settings.fanartPlaceholderConfigured': 'Neuen Schlüssel eingeben, um zu ersetzen',
    'settings.fanartPlaceholderEmpty': 'Optional – aktiviert Künstlerbilder',
    'settings.discogsPlaceholderConfigured': 'Neues Token eingeben, um zu ersetzen',
    'settings.discogsPlaceholderEmpty': 'Optional – erhöht das Rate-Limit beim Tag-Import',
    'settings.listenBrainzPlaceholderConfigured': 'Neues Token eingeben, um zu ersetzen',
    'settings.listenBrainzPlaceholderEmpty': 'ListenBrainz-Benutzertoken einfügen',
    'settings.hostLabel': 'LMS Host',
    'settings.portLabel': 'Port',
    'settings.playerIdLabel': 'Player ID',
    'settings.lmsMacAddress': 'LMS MAC-Adresse (Wake-on-LAN)',
    'settings.lmsMacAddressHint':
      'Wird beim Öffnen der App als Wecksignal geschickt, damit ein schlafender Server hochfährt.',
    'nav.settings': 'Einstellungen',
    'nav.primary': 'Hauptnavigation',
    'nav.brandMotto': 'Fokus auf die Musik',
    'nav.search': 'Suche',
    'nav.library': 'Bibliothek',
    'nav.queue': 'Warteschlange',
    'nav.back': 'Zurück',
    'lms.downBanner': 'LMS-Server nicht erreichbar — Weckversuch läuft…',
    'connection.lost': 'Verbindung zum Server verloren — Wiederverbindung läuft…',
    'connection.reconnecting': 'Verbindung wird wiederhergestellt…',
    'player.statusUnavailable':
      'Lautsprecher antwortet nicht — der Musikserver ist erreichbar, prüfe den Lautsprecher',
    'player.lmsDisconnected': 'Keine Verbindung zum Musikserver',
    'player.disconnected': 'Lautsprecher hat die Verbindung zum Server verloren',
    'home.searchPlaceholder': 'Alben, Künstler oder Titel suchen…',
    'home.emptyState.title': 'Hier ist noch nichts',
    'home.emptyState.description': 'Starte eine Suche, um Musik in deiner Bibliothek zu finden.',
    'home.recentlyAdded': 'Kürzlich hinzugefügt',
    'home.minLengthHint': 'Gib mindestens 2 Zeichen ein, um Vorschläge zu sehen.',
    'home.suggestionsOne': '{count} Vorschlag',
    'home.suggestionsOther': '{count} Vorschläge',
    'home.loading': 'Wird geladen…',
    'home.searching': 'Suche läuft…',
    'home.artistsSection': 'Künstler',
    'home.tracksSection': 'Titel',
    'home.albumsSection': 'Alben',
    'home.viewArtist': 'Künstler {name} anzeigen',
    'home.goToArtist': 'Zum Künstler',
    'home.playAlbum': 'Album abspielen',
    'home.addAlbumToQueue': 'Album {title} zur Warteschlange hinzufügen',
    'home.addAlbumToQueueButton': 'Warteschlange',
    'queue.title': 'Warteschlange',
    'queue.menu': 'Optionen',
    'queue.empty': 'Deine Warteschlange ist aktuell leer.',
    'queue.clear': 'Warteschlange leeren',
    'queue.jumpFailed': 'Wechsel zum Titel fehlgeschlagen',
    'queue.added': 'Zur Warteschlange hinzugefügt',
    'queue.addedNext': 'Wird als Nächstes gespielt',
    'queue.addFailed': 'Nicht zur Warteschlange hinzugefügt',
    'queue.moreOptions': 'Weitere Optionen für {title}',
    'queue.playNext': 'Als Nächstes spielen',
    'queue.addToEnd': 'Ans Ende der Warteschlange',
    'queue.playOnly': 'Nur diesen Titel spielen',
    'queue.removed': 'Aus Warteschlange entfernt',
    'queue.removedCountOne': '{count} Titel entfernt',
    'queue.removedCountOther': '{count} Titel entfernt',
    'queue.undo': 'Rückgängig',
    'queue.restoreFailed': 'Titel nicht wiederhergestellt',
    'queue.error.action.remove': 'Entfernen',
    'queue.error.action.reorder': 'Verschieben',
    'queue.error.action.radioMode': 'Radiomodus',
    'queue.error.action.clear': 'Leeren',
    'queue.error.action.load': 'Laden',
    'queue.loading': 'Warteschlange wird geladen…',
    'library.emptyLocal': 'Keine Alben in deiner Bibliothek gefunden',
    'library.emptyTidal': 'Keine Alben in deiner Tidal-Bibliothek gefunden',
    'library.featuredTidal': 'Neu bei Tidal',
    'library.noFilterMatch': 'Keine Alben entsprechen den aktuellen Filtern',
    'library.rescanScanning': 'Bibliothek wird durchsucht…',
    'library.rescanStarting': 'Scan wird gestartet…',
    'library.rescanServerError': 'Musikserver konnte nicht erreicht werden',
    'library.loadMore': 'Mehr laden',
    'library.loadMoreError': 'Weitere Alben konnten nicht geladen werden',
    'library.filterAdjustedSort':
      'Nach Künstler sortiert – „Kürzlich hinzugefügt" kennt keine Dekaden',
    'library.filterAdjustedDecade':
      'Dekaden-Filter entfernt – „Kürzlich hinzugefügt" gilt für die ganze Bibliothek',
    'library.errorLocal': 'Bibliothek konnte nicht geladen werden',
    'library.errorTidal': 'Tidal-Alben konnten nicht geladen werden',
    'library.sort.artistAz': 'Künstler A–Z',
    'library.sort.titleAz': 'Album A–Z',
    'library.sort.yearNewest': 'Neueste zuerst',
    'library.sort.recentlyAdded': 'Kürzlich hinzugefügt',
    'library.searchLabel': 'Bibliothek durchsuchen',
    'library.searchPlaceholder': 'Alben und Künstler suchen',
    'library.searchFormatPlaceholder': 'In {format} suchen',
    'library.genreFilterLabel': 'Nach Genre filtern',
    'library.genrePlaceholder': 'Genre finden',
    'library.unknownYear': 'Jahr unbekannt',
    'library.browseModeLabel': 'Anzeigen nach',
    'library.browseAlbums': 'Alben',
    'library.browseArtists': 'Künstler',
    'library.artistsEmpty': 'Keine Künstler gefunden',
    'library.errorArtists': 'Künstler konnten nicht geladen werden',
    'library.loadMoreArtistsError': 'Weitere Künstler konnten nicht geladen werden',
    'library.searchArtistsPlaceholder': 'Künstler suchen',
    'library.recentlyAddedCapNotice':
      'Ende der Liste – LMS liefert höchstens die 100 zuletzt hinzugefügten Alben.',
    'library.decadeScopeNotice':
      'Innerhalb einer Dekade ordnet der Server zuerst nach Jahr, darin nach {sort}. Alben ohne Jahresangabe gehören zu keiner Dekade und erscheinen nur ohne Dekaden-Filter.',
    'library.clearFilters': 'Alle Filter zurücksetzen',
    'library.decadeAll': 'Alle Jahre',
    'library.decade2020s': '2020er',
    'library.decade2010s': '2010er',
    'library.decade2000s': '2000er',
    'library.decade1990s': '90er',
    'library.decadeOlder': 'Älter',
    'library.filterSummaryNone': 'Alle Alben',
    'library.filterSummaryAria': 'Sortieren und filtern: {filters}',
    'library.filterSummaryFormat': 'Format: {format}',
    'library.formatFilterLabel': 'Format',
    'library.filterSheetTitle': 'Sortieren & filtern',
    'library.filterSheetClose': 'Sortieren und filtern schließen',
    'library.filterSheetDone': 'Alben anzeigen',
    'queue.dragHint': 'Ziehe eine Zeile und lasse sie auf dem markierten Ziel los.',
    'queue.dropAfter': 'Nach diesem Titel einfügen.',
    'queue.dropBefore': 'Vor diesem Titel einfügen.',
    'queue.dragging': 'Zeile wird verschoben… lasse sie auf einem markierten Ziel los.',
    'queue.dragOverlay': 'Titel wird verschoben',
    'queue.nowPlayingLabel': 'Läuft gerade',
    'setup.title': 'Ersteinrichtung',
    'setup.next': 'Weiter',
    'setup.back': 'Zurück',
    'setup.skip': 'Später einrichten',
    'setup.save': 'Konfiguration speichern',
    'setup.error.loadFailed': 'Die Konfiguration konnte nicht geladen werden.',
    'setup.error.saveFailed': 'Das Speichern der Konfiguration ist fehlgeschlagen.',
    'setup.hint.connection': 'Verwende Host und Port deines Lyrion Music Servers.',
    'setup.hint.keys': 'API-Schlüssel sind optional, verbessern aber Cover und Scrobbling.',
    'setup.hint.discogs':
      'Kostenlos. Ermöglicht das Stöbern in Alben nach Tag und ergänzt Künstler- und Albumtexte, die Wikipedia fehlen. Erzeuge ein persönliches Token unter ',
    'setup.hint.fanart':
      'Kostenlos. Melde dich bei Fanart.tv an und kopiere deinen persönlichen API-Schlüssel aus deinem Profil: ',
    'setup.playerOnline': 'online',
    'setup.doneConnected': 'Signalform ist mit {host} · {player} verbunden.',
    'setup.scan': 'Server suchen',
    'setup.scanning': 'Suche…',
    'setup.playerTitle': 'Player wählen',
    'setup.hint.player': 'Diesen Player steuert Signalform.',
    'setup.keysTitle': 'API-Schlüssel',
    'setup.doneTitle': 'Fertig',
    'setup.finish': "Los geht's",
    'settings.section.integration': 'Musikserver',
    'settings.section.experience': 'Player',
    'settings.section.artistImagesAndTags': 'Künstlerbilder & Tags',
    'settings.section.advanced': 'Erweitert',
    'settings.error.loadFailed': 'Einstellungen konnten nicht geladen werden.',
    'settings.error.saveFailed': 'Das Speichern der Einstellungen ist fehlgeschlagen.',
    'settings.error.notSaved': '{setting}: nicht gespeichert',
    'artist.enrichment.heading': 'Künstlerbiografie',
    'artist.enrichment.error.notFound': 'Keine zusätzlichen Künstlerinformationen verfügbar.',
    'artist.enrichment.error.unavailable': 'Künstlerinformationen sind derzeit nicht verfügbar.',
    'album.enrichment.heading': 'Albumnotizen',
    'album.enrichment.error.notFound': 'Keine zusätzlichen Albuminformationen verfügbar.',
    'album.enrichment.error.unavailable': 'Albuminformationen sind derzeit nicht verfügbar.',
    'album.trackCountOne': '{count} Titel',
    'album.trackCountOther': '{count} Titel',
    'enrichment.listenersOne': '{count} Hörer',
    'enrichment.listenersOther': '{count} Hörer',
    'enrichment.playsOne': '{count} Wiedergabe',
    'enrichment.playsOther': '{count} Wiedergaben',
    'album.errorNotFoundTitle': 'Album nicht gefunden',
    'album.errorNotFoundMessage': 'Dieses Album ist nicht verfügbar.',
    'nowPlaying.emptyTitle': 'Kein Titel wird abgespielt',
    'nowPlaying.emptySubtitle': 'Suche und starte Musik, um sie hier zu sehen',
    'nowPlaying.upNext': 'Als Nächstes',
    'nowPlaying.queueEmpty': 'Die Warteschlange ist leer',
    'nowPlaying.viewFullQueue': 'Warteschlange anzeigen',
    'nowPlaying.title': 'Wiedergabe',
    'nowPlaying.playingBadge': 'Läuft gerade',
    'nowPlaying.pausedBadge': 'Pausiert',
    'nowPlaying.shuffle.off': 'Zufallswiedergabe aus',
    'nowPlaying.shuffle.songs': 'Titel zufällig',
    'nowPlaying.shuffle.albums': 'Alben zufällig',
    'nowPlaying.repeat.off': 'Wiederholung aus',
    'nowPlaying.repeat.track': 'Titel wiederholen',
    'nowPlaying.repeat.playlist': 'Warteschlange wiederholen',
    'artist.errorNotFoundMessage': 'Für diesen Künstler wurden keine Alben gefunden.',
    'artist.errorServerMessage': 'Beim Laden dieses Künstlers ist ein Fehler aufgetreten.',
    'artist.localEmpty': 'Keine Alben für {name} gefunden',
    'artist.topTracksHeading': 'Top-Titel',
    'artist.sortLabel': 'Sortieren',
    'artist.sort.year': 'Jahr',
    'artist.sort.popularity': 'Beliebtheit',
    'artist.sort.title': 'A-Z',
    'artist.similarHeading': 'Das könnte dir auch gefallen',
    'artist.similarInLibrarySr': 'In Bibliothek',
    'artist.similarMatch': '{percent}% Übereinstimmung',
    'queue.radioModeToggle': 'Radio',
    'queue.radioModeSeparator': '— Radiomodus —',
    'queue.updating': 'Warteschlange wird aktualisiert…',
    'home.tidalUnavailable':
      'Tidal ist momentan nicht erreichbar. Es werden nur lokale Ergebnisse angezeigt.',
    'common.tryAgain': 'Erneut versuchen',
    'queue.selectMode': 'Auswählen',
    'queue.cancelSelect': 'Abbrechen',
    'queue.removeSelected': 'Auswahl entfernen',
    'queue.removeTrack': '{title} aus Warteschlange entfernen',
    'queue.reorderTrack': '{title} verschieben',
    'queue.selectAll': 'Alle auswählen',
    'queue.clearConfirm': 'Wirklich leeren?',
    'artist.addAllTopTracksToQueue': 'Alle zur Warteschlange',
    'artist.startRadio': 'Künstler-Radio',
    'artist.radioStarting': 'Radio wird gestartet…',
    'artist.radioError': 'Radio konnte nicht gestartet werden',
    'artist.genreRadioError': 'Radio konnte nicht gestartet werden',
    'search.clear': 'Suche leeren',
    'search.genreRadioFor': 'Radio „{name}“ starten',
    'search.genreRadioSearching': 'Suche läuft…',
    'search.tagsSection': 'Tags',
    'search.tagAlbumCountOne': '{count} Album',
    'search.tagAlbumCountOther': '{count} Alben',
    'tags.loadMore': 'Mehr laden',
    'tags.emptyTitle': 'Keine Alben gefunden',
    'tags.emptyDescription': 'Discogs hat keine Kandidaten für diesen Tag.',
    'tags.errorDiscogs': 'Discogs nicht erreichbar — bitte erneut versuchen.',
    'tags.errorDiscogsConfig': 'Trage in den Einstellungen einen Discogs-Token ein.',
    'tags.errorGeneric': 'Das konnte nicht geladen werden — bitte erneut versuchen.',
    'settings.personalRadio': 'Persönliches Radio',
    'settings.personalRadioHint': 'Spielt Musik basierend auf deiner ListenBrainz-Hörhistorie.',
    'settings.scrobbling': 'Scrobbling',
    'settings.scrobblingHint':
      'Überträgt Wiedergaben an dein ListenBrainz-Profil. Erfordert einen Token.',
    'settings.listeningSection': 'ListenBrainz',
    'settings.discoverySlider': 'Komfort ↔ Entdeckung',
    'settings.discoveryComfort': 'Nur Bekanntes',
    'settings.discoveryNew': 'Nur Neues',
    'home.radioHeading': 'Radio',
    'home.personalRadio': 'Persönliches Radio',
    'home.personalRadioDescription': 'Musik passend zu dem, was du hörst',
    'home.personalRadioStarting': 'Wird gestartet…',
    'home.personalRadioError': 'Persönliches Radio konnte nicht gestartet werden',
    'home.lovedRadio': 'Lieblingstitel-Radio',
    'home.lovedRadioDescription': 'Deine Lieblingstitel in zufälliger Folge',
    'home.lovedRadioStarting': 'Wird gestartet…',
    'home.lovedRadioError': 'Lieblingstitel-Radio konnte nicht gestartet werden',
    'sleepTimer.label': 'Sleep-Timer',
    'sleepTimer.off': 'Aus',
    'sleepTimer.min15': '15 Min',
    'sleepTimer.min30': '30 Min',
    'sleepTimer.min45': '45 Min',
    'sleepTimer.min60': '60 Min',
    'playlists.title': 'Playlists',
    'playlists.namePlaceholder': 'Playlist-Name',
    'playlists.save': 'Warteschlange speichern',
    'playlists.loadAria': 'Playlist {name} laden',
    'playlists.deleteConfirm': 'Zum Löschen erneut tippen',
    'playlists.deleteAria': 'Playlist {name} löschen',
    'playlists.deleteConfirmAria': 'Zum Löschen der Playlist {name} erneut tippen',
    'playlists.renameAria': 'Playlist {name} umbenennen',
    'playlists.renameInputAria': 'Neuer Name für Playlist {name}',
    'playlists.renameConfirm': 'Name speichern',
    'playlists.renameCancel': 'Abbrechen',
    'playlists.empty': 'Noch keine gespeicherten Playlists',
    'playlists.error': 'Etwas ist schiefgelaufen. Bitte erneut versuchen.',
    'playlists.errorNoPlaylistDir':
      'Im Lyrion Music Server ist kein Playlist-Ordner konfiguriert, deshalb kann er keine Playlists speichern. Bitte in den LMS-Einstellungen einen Playlist-Ordner festlegen.',
    'playlists.errorPlaylistGone':
      'Diese Playlist gibt es im Lyrion Music Server nicht mehr. Die Liste war nicht mehr aktuell.',
    'playlists.tracksShowAria': 'Titel der Playlist {name} anzeigen',
    'playlists.tracksHideAria': 'Titel der Playlist {name} ausblenden',
    'playlists.tracksLoading': 'Titel werden geladen …',
    'playlists.tracksEmpty': 'Diese Playlist enthält keine Titel',
    'playlists.tracksMore': 'Weitere Titel anzeigen',
    'playlists.trackRemoveAria': '{title} aus Playlist {name} entfernen',
    'playlists.tidal.heading': 'Bei Tidal',
    'playlists.tidal.loading': 'Tidal-Playlists werden geladen…',
    'playlists.tidal.empty': 'Keine Tidal-Playlists gefunden',
    'playlists.tidal.error': 'Tidal-Playlists konnten nicht geladen werden.',
    'playlists.tidal.playAria': 'Tidal-Playlist {name} abspielen',
    'playlists.tidal.playPendingAria': 'Tidal-Playlist {name} wird gestartet',
    'playlists.tidal.tracksShowAria': 'Titel der Tidal-Playlist {name} anzeigen',
    'playlists.tidal.tracksHideAria': 'Titel der Tidal-Playlist {name} ausblenden',
    'playlists.tidal.tracksLoading': 'Titel werden geladen…',
    'playlists.tidal.tracksEmpty': 'Diese Playlist enthält keine Titel',
    'playlists.tidal.tracksMore': 'Weitere Titel anzeigen',
    'playlists.tidal.trackCount': '{count} Titel',
    'playlists.import.heading': 'Playlist zusammenstellen',
    'playlists.import.placeholder': 'Led Zeppelin - Stairway to Heaven',
    'playlists.import.textAria': 'Zu importierende Titelliste',
    'playlists.import.hint':
      'Ein Titel pro Zeile — "Interpret - Titel". CSV-Exporte funktionieren auch: Exportify für Spotify, TuneMyMusic für Apple oder YouTube Music.',
    'playlists.import.submit': 'Suchen & abspielen',
    'playlists.import.running': 'Wird gesucht…',
    'playlists.import.result': '{imported} von {total} Titeln gefunden',
    'playlists.import.skipped': '{count} Zeilen waren nicht lesbar',
    'playlists.import.missingToggle': '{count} nicht gefundene Titel anzeigen',
    'playlists.import.missingHide': 'Nicht gefundene Titel ausblenden',
    'playlists.import.empty': 'Aus diesem Text konnten keine Titel gelesen werden.',
    'playlists.import.resultNoneResolved':
      'Keiner dieser Titel ist in deiner Bibliothek oder bei Tidal.',
    'playlists.import.truncated': 'Es werden nur die ersten {limit} Titel importiert.',
    'playlists.import.error': 'Der Import ist fehlgeschlagen. Bitte erneut versuchen.',
    'playlists.import.sourceLegend': 'Woher die Titel kommen',
    'playlists.import.sourcePaste': 'Liste einfügen',
    'playlists.import.sourceDiscovery': 'Entdecken',
    'playlists.import.discoveryKindLabel': 'Quelle',
    'playlists.import.discoveryKindTopTracks': 'Meine Top-Titel',
    'playlists.import.discoveryKindLoved': 'Meine Lieblingstitel',
    'playlists.import.discoveryKindTag': 'Top-Titel zu einem Tag',
    'playlists.import.discoveryKindArtist': 'Top-Titel eines Interpreten',
    'playlists.import.discoveryKindRecommended': 'Für mich empfohlen',
    'playlists.import.discoveryPeriodLabel': 'Zeitraum',
    'playlists.import.discoveryPeriod7day': 'Letzte 7 Tage',
    'playlists.import.discoveryPeriod1month': 'Letzter Monat',
    'playlists.import.discoveryPeriod12month': 'Letzte 12 Monate',
    'playlists.import.discoveryPeriodOverall': 'Gesamt',
    'playlists.import.discoveryTagLabel': 'Tag',
    'playlists.import.discoveryTagPlaceholder': 'krautrock',
    'playlists.import.discoveryArtistLabel': 'Interpret',
    'playlists.import.discoveryArtistPlaceholder': 'Radiohead',
    'playlists.import.discoveryLimitLabel': 'Wie viele Titel',
    'playlists.import.saveToggle': 'Auch als Playlist speichern',
    'playlists.import.saveNameLabel': 'Playlist-Name',
    'playlists.import.saveNamePlaceholder': 'Autofahrt',
    'playlists.import.estimate': 'Sucht {count} Titel — das kann bis zu {seconds} Sekunden dauern.',
    'playlists.import.resultPlaying': 'Läuft jetzt.',
    'playlists.import.resultSaved': 'Als Playlist {name} gespeichert.',
    'playlists.import.errorDiscoveryNotConfigured':
      'ListenBrainz ist nicht eingerichtet. Trage in den Einstellungen deinen ListenBrainz-Namen ein.',
    'playlists.import.errorDiscoveryUnavailable':
      'Vorschläge konnten nicht geladen werden. Bitte erneut versuchen.',
    'library.sourceLocal': 'Lokal',
    'library.sourceTidal': 'Tidal',
    'artist.localHeading': 'In deiner Bibliothek',
    'artist.tidalHeading': 'Bei Tidal',
    'artist.singlesHeading': 'Singles & EPs',
    'artist.compilationsHeading': 'Compilations',
    'album.titleFallback': 'Album',
    'nowPlaying.dismissError': 'Ausblenden',
    'nowPlaying.lmsConnecting': 'Verbindung wird hergestellt…',
    'source.local': 'Lokal',
    'source.qobuz': 'Qobuz',
    'source.tidal': 'Tidal',
    'source.unknown': 'Unbekannt',
    'source.alsoAvailable': 'Auch verfügbar auf: {sources}',
    'source.tooltip.local': 'Wird aus der lokalen Bibliothek abgespielt',
    'source.tooltip.qobuz': 'Wird von Qobuz gestreamt',
    'source.tooltip.tidal': 'Wird von Tidal gestreamt',
    'source.tooltip.unknown': 'Quelle unbekannt',
    'settings.fanartKeyLabel': 'Fanart.tv-API-Schlüssel',
    'settings.discogsTokenLabel': 'Discogs-Token',
    'settings.discogsTokenHint': 'Optional. Erhöht das Rate-Limit beim Tag-Import.',
    'settings.listenBrainzUsernameLabel': 'ListenBrainz-Benutzername',
    'settings.listenBrainzTokenLabel': 'ListenBrainz-Token',
    'settings.listenBrainzTokenHint':
      'Dein Benutzertoken findest du unter listenbrainz.org/settings.',
    'user.selectTitle': 'Wer bist du?',
    'settings.listenBrainzGlobalHint':
      'Gemeinsamer Account: wird für Discovery genutzt und für Scrobbling, Loves und persönliches Radio, solange es höchstens ein Profil gibt.',
    'settings.profilesSection': 'Profile',
    'settings.profilesHint':
      'Ab zwei Profilen scrobbelt, liebt und spielt persönliches Radio jedes Profil mit seinem eigenen ListenBrainz-Account.',
    'settings.profileNameLabel': 'Name',
    'settings.profileListenBrainzUsernameLabel': 'ListenBrainz-Benutzername',
    'settings.profileListenBrainzTokenLabel': 'ListenBrainz-Token',
    'settings.profileTokenSet': 'Token gesetzt',
    'settings.profileTokenClear': 'Token entfernen',
    'settings.profileSave': 'Profil speichern',
    'settings.profileSaved': 'Profil gespeichert',
    'settings.profileNoListenBrainz':
      'Kein ListenBrainz-Account für dieses Profil. Wiedergaben werden nicht gescrobbelt, Loves und persönliches Radio sind nicht verfügbar.',
    'settings.profileNoListenBrainzToken':
      'Kein ListenBrainz-Token für dieses Profil. Wiedergaben werden nicht gescrobbelt, Loves sind nicht verfügbar.',
    'settings.profileUsesGlobalListenBrainz':
      'Nutzt den gemeinsamen ListenBrainz-Account aus dem Abschnitt „ListenBrainz“.',
    'settings.profileThisIsMe': 'Das bin ich',
    'settings.profileDelete': 'Profil löschen',
    'settings.profileDeleteConfirm': 'Wirklich löschen?',
    'settings.profileAddLabel': 'Neues Profil',
    'settings.profileAddButton': 'Profil hinzufügen',
    'settings.profileActionError':
      'Profile konnten nicht aktualisiert werden. Bitte versuche es erneut.',
    'settings.scrobbleTarget': 'Scrobbelt gerade auf',
    'settings.scrobbleTargetNone': 'Gerade wird niemand gescrobbelt.',
    'setup.fanartKeyLabel': 'Fanart.tv-API-Schlüssel',
    'setup.fanartKeyPlaceholder': 'Optional — aktiviert Künstlerbilder',
    'setup.discogsTokenPlaceholder': 'Optional — aktiviert das Stöbern in Alben nach Tag',
    'library.sourceTabsLabel': 'Musikquelle',
    'library.sortOrderLabel': 'Sortierung',
    'library.decadeFilterLabel': 'Nach Dekade filtern',
    'library.gridView': 'Rasteransicht',
    'library.listView': 'Listenansicht',
    'library.rescanAriaIdle': 'Lokale Bibliothek aktualisieren',
    'library.rescanAriaScanning': 'Bibliothek wird durchsucht…',
    'queue.trackListLabel': 'Titel in der Warteschlange',
    'queue.radioBoundaryLabel': 'Ab hier beginnt der Radiomodus',
    'queue.selectTrack': '{title} auswählen',
    'nowPlaying.regionLabel': 'Läuft gerade',
    'nowPlaying.trackAnnouncement': 'Läuft jetzt: {title} von {name}',
    'nowPlaying.pausedAnnouncement': 'Pausiert: {title}',
    'nowPlaying.errorAnnouncement': 'Fehler: {message}',
    'nowPlaying.queuePreviewLabel': 'Kommende Titel',
    'nowPlaying.queuedTracksLabel': 'Titel in der Warteschlange',
    'nowPlaying.goToArtist': 'Zur Seite von {name}',
    'nowPlaying.goToAlbum': 'Zum Album {title}',
    'nowPlaying.loveTrack': 'Titel liken',
    'nowPlaying.unloveTrack': 'Like entfernen',
    'nowPlaying.volumeControl': 'Lautstärkeregelung',
    'nowPlaying.volumeSlider': 'Lautstärkeregler',
    'nowPlaying.mute': 'Stummschalten',
    'nowPlaying.unmute': 'Stummschaltung aufheben',
    'home.resultsListLabel': 'Suchergebnisse',
    'home.autocompleteLabel': 'Suchvorschläge',
    'home.searchForQuery': 'Nach {query} suchen',
    'home.playAlbumAria': 'Album abspielen: {title}',
    'home.goToArtistAria': 'Zum Künstler {name}',
    'nowPlaying.play': 'Abspielen',
    'nowPlaying.pause': 'Pause',
    'nowPlaying.skipPrevious': 'Zum vorherigen Titel springen',
    'nowPlaying.skipNext': 'Zum nächsten Titel springen',
    'nowPlaying.playbackTime': 'Wiedergabezeit: {time}',
    'nowPlaying.playbackPosition': 'Wiedergabeposition: {time}',
    'requestError.message': '{action}: {reason}',
    'nowPlaying.error.action.play': 'Abspielen',
    'nowPlaying.error.action.next': 'Weiter',
    'nowPlaying.error.action.previous': 'Zurück',
    'nowPlaying.error.action.pause': 'Pause',
    'nowPlaying.error.action.resume': 'Fortsetzen',
    'nowPlaying.error.action.volume': 'Lautstärke',
    'nowPlaying.error.action.seek': 'Spulen',
    'nowPlaying.error.action.time': 'Laufzeit',
    'nowPlaying.error.action.shuffle': 'Zufall',
    'nowPlaying.error.action.repeat': 'Wiederholen',
    'requestError.reason.timeout': 'Server antwortet nicht',
    'requestError.reason.network': 'keine Verbindung',
    'requestError.reason.unreachable': 'Server nicht erreichbar',
    'requestError.reason.failed': 'fehlgeschlagen',
    'requestError.reason.invalidRequest': 'ungültige Anfrage',
    'requestError.reason.cancelled': 'abgebrochen',
    'requestError.reason.retry': 'erneut versuchen',
    'nowPlaying.error.volumeRange': 'Lautstärke: nur 0 bis 100 möglich',
    'nowPlaying.error.seekDurationUnknown': 'Spulen: Titellänge unbekannt',
    'nowPlaying.error.seekOutOfRange': 'Spulen: Position außerhalb des Titels',
    'quality.ariaLabel': 'Qualität: {quality}',
    'quality.ariaLabelLossless': 'Verlustfreie Qualität: {quality}',
    'quality.sourceAriaLabel': 'Quelle: {source}',
  },
}

export function getMessage(language: Language, key: MessageKey): string {
  const languageMessages = messages[language]
  if (!languageMessages) return key
  return languageMessages[key] ?? key
}
