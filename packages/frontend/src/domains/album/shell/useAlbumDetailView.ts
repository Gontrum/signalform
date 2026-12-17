import { onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isTidalAlbumId } from '@signalform/shared'
import type { AlbumEnrichment, EnrichmentErrorState } from '@/platform/api/enrichmentApi'
import { getAlbumEnrichment, mapEnrichmentError } from '@/platform/api/enrichmentApi'
import { playAlbum, playTidalSearchAlbum } from '@/platform/api/playbackApi'
import { getTidalAlbumDetail } from '@/platform/api/tidalAlbumsApi'
import { useTransientSet } from '@/app/useTransientSet'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import type { QueuePlacement } from '@/domains/queue/core/types'
import { insertTracksNext } from '@/domains/queue/shell/insertTracksNext'
import { useAddToQueueToast } from '@/domains/queue/shell/useAddToQueueToast'
import {
  addAlbumToQueue,
  addTidalSearchAlbumToQueue,
  addToQueue,
  insertAlbumNext,
} from '@/platform/api/queueApi'
import { getAlbumDetail } from '@/platform/api/albumApi'
import { getHistoryStateValue } from '@/utils/historyState'
import {
  getAlbumErrorStatus,
  getAlbumIdParam,
  getHistoryString,
  getHistoryStringArray,
  getPlaybackFromTrack,
  parseTidalAudioQuality,
  toTidalSearchFallbackAlbum,
} from '../core/service'
import type { AlbumDetailResponse, AlbumDetailStatus } from '../core/types'

type UseAlbumDetailViewResult = {
  readonly albumId: string
  readonly status: Ref<AlbumDetailStatus>
  readonly album: Ref<AlbumDetailResponse | null>
  readonly errorMessage: Ref<string>
  readonly coverError: Ref<boolean>
  readonly enrichment: Ref<AlbumEnrichment | null>
  readonly albumEnrichmentLoading: Ref<boolean>
  readonly albumEnrichmentError: Ref<EnrichmentErrorState>
  readonly queueSuccessUrls: ReturnType<typeof useTransientSet<string>>
  readonly queueErrorUrls: ReturnType<typeof useTransientSet<string>>
  readonly albumQueueSuccessFlag: ReturnType<typeof useTransientSet<string>>
  readonly albumQueueErrorFlag: ReturnType<typeof useTransientSet<string>>
  readonly albumQueueKey: 'album'
  readonly onCoverError: () => void
  readonly handlePlayAlbum: () => Promise<void>
  readonly handlePlayFromTrack: (index: number) => Promise<void>
  readonly handlePlayOnlyTrack: (index: number) => Promise<void>
  readonly handleAddTrackToQueue: (url: string, placement: QueuePlacement) => Promise<void>
  readonly handleAddAlbumToQueue: (placement: QueuePlacement) => Promise<void>
  readonly handleArtistClick: () => void
}

export const useAlbumDetailView = (): UseAlbumDetailViewResult => {
  const route = useRoute()
  const router = useRouter()
  const playbackStore = usePlaybackStore()

  const albumId = getAlbumIdParam(route.params['albumId'])
  const isTidalSearchPath = route.name === 'tidal-search-album'

  const tidalSearchTitle = typeof route.query['title'] === 'string' ? route.query['title'] : ''
  const tidalSearchArtist = typeof route.query['artist'] === 'string' ? route.query['artist'] : ''
  const tidalSearchCoverArtUrlRaw = getHistoryStateValue('coverArtUrl')
  const tidalSearchCoverArtUrl =
    typeof tidalSearchCoverArtUrlRaw === 'string' ? tidalSearchCoverArtUrlRaw : null
  const tidalSearchTrackUrls = getHistoryStringArray(getHistoryStateValue('trackUrls'))
  const tidalSearchTrackTitles = getHistoryStringArray(getHistoryStateValue('trackTitles'))

  const status = ref<AlbumDetailStatus>('loading')
  const album = ref<AlbumDetailResponse | null>(null)
  const errorMessage = ref('')
  const coverError = ref(false)
  const enrichment = ref<AlbumEnrichment | null>(null)
  const albumEnrichmentLoading = ref(false)
  const albumEnrichmentError = ref<EnrichmentErrorState>({ kind: 'none' })

  const showAddToQueueToast = useAddToQueueToast()
  const queueSuccessUrls = useTransientSet<string>(1500)
  const queueErrorUrls = useTransientSet<string>(2000)
  const albumQueueSuccessFlag = useTransientSet<string>(1500)
  const albumQueueErrorFlag = useTransientSet<string>(2000)
  const albumQueueKey = 'album' as const

  const loadEnrichment = async (artist: string, title: string): Promise<void> => {
    if (artist === '' || title === '') {
      return
    }
    albumEnrichmentLoading.value = true
    albumEnrichmentError.value = { kind: 'none' }
    const enrichmentResult = await getAlbumEnrichment(artist, title)
    if (enrichmentResult.ok) {
      enrichment.value = enrichmentResult.value
      albumEnrichmentError.value = { kind: 'none' }
    } else {
      enrichment.value = null
      albumEnrichmentError.value = mapEnrichmentError(enrichmentResult.error)
    }
    albumEnrichmentLoading.value = false
  }

  onMounted(async () => {
    if (isTidalSearchPath) {
      album.value = toTidalSearchFallbackAlbum({
        title: tidalSearchTitle,
        artist: tidalSearchArtist,
        coverArtUrl: tidalSearchCoverArtUrl,
        trackUrls: tidalSearchTrackUrls,
        trackTitles: tidalSearchTrackTitles,
      })
      status.value = 'success'
      void loadEnrichment(tidalSearchArtist, tidalSearchTitle)
      return
    }

    if (isTidalAlbumId(albumId)) {
      // Use history.state as immediate hint to avoid flicker on initial navigation
      const hintTitle = getHistoryString(getHistoryStateValue('tidalTitle'))
      const hintArtist = getHistoryString(getHistoryStateValue('tidalArtist'))
      const hintCoverArtUrl = getHistoryStateValue('tidalCoverArtUrl')
      if (hintTitle !== '') {
        album.value = {
          id: albumId,
          title: hintTitle,
          artist: hintArtist,
          releaseYear: null,
          coverArtUrl: typeof hintCoverArtUrl === 'string' ? hintCoverArtUrl : null,
          tracks: [],
        }
      }

      const detailResult = await getTidalAlbumDetail(albumId)
      if (detailResult.ok) {
        const artistForEnrichment =
          detailResult.value.artist !== '' ? detailResult.value.artist : hintArtist
        const coverArtUrl =
          detailResult.value.coverArtUrl !== ''
            ? detailResult.value.coverArtUrl
            : typeof hintCoverArtUrl === 'string'
              ? hintCoverArtUrl
              : null
        album.value = {
          id: albumId,
          title: detailResult.value.title !== '' ? detailResult.value.title : hintTitle,
          artist: artistForEnrichment,
          releaseYear: null,
          coverArtUrl,
          tracks: detailResult.value.tracks.map((track) => ({
            id: track.id,
            trackNumber: track.trackNumber,
            title: track.title,
            artist: '',
            duration: track.duration,
            url: track.url,
            audioQuality: parseTidalAudioQuality(track.url),
          })),
        }
        status.value = 'success'
        void loadEnrichment(artistForEnrichment, album.value.title)
      } else {
        errorMessage.value = detailResult.error.message
        status.value = getAlbumErrorStatus(detailResult.error.type)
      }
      return
    }

    const albumResult = await getAlbumDetail(albumId)
    if (albumResult.ok) {
      album.value = albumResult.value
      status.value = 'success'
      void loadEnrichment(albumResult.value.artist, albumResult.value.title)
      return
    }

    errorMessage.value = albumResult.error.message
    status.value = getAlbumErrorStatus(albumResult.error.type)
  })

  const onCoverError = (): void => {
    coverError.value = true
  }

  // Use loaded track URLs from album.value if available; otherwise fall back to history.state URLs
  const getTidalSearchTrackUrls = (): ReadonlyArray<string> =>
    album.value !== null && album.value.tracks.length > 0
      ? album.value.tracks.map((t) => t.url).filter((u) => u !== '')
      : tidalSearchTrackUrls

  const handlePlayAlbum = async (): Promise<void> => {
    if (isTidalSearchPath) {
      const trackUrls = getTidalSearchTrackUrls()
      const playResult = await playTidalSearchAlbum(tidalSearchTitle, tidalSearchArtist, trackUrls)
      if (!playResult.ok) {
        return
      }
      return
    }

    const playResult = await playAlbum(albumId)
    if (!playResult.ok) {
      return
    }
  }

  const handlePlayFromTrack = async (index: number): Promise<void> => {
    if (album.value === null) {
      return
    }
    const playback = getPlaybackFromTrack(album.value, index)
    if (playback === undefined) {
      return
    }
    await playbackStore.play(playback.track, playback.followingUrls)
  }

  const handlePlayOnlyTrack = async (index: number): Promise<void> => {
    if (album.value === null || playbackStore.isLoading) {
      return
    }
    const playback = getPlaybackFromTrack(album.value, index)
    if (playback === undefined) {
      return
    }
    await playbackStore.play(playback.track)
  }

  const handleAddTrackToQueue = async (url: string, placement: QueuePlacement): Promise<void> => {
    if (url === '') {
      return
    }
    const queueResult = await (placement === 'next' ? insertTracksNext([url]) : addToQueue(url))
    showAddToQueueToast(queueResult.ok, placement)
    if (queueResult.ok) {
      queueSuccessUrls.add(url)
    } else {
      queueErrorUrls.add(url)
    }
  }

  const requestAlbum = async (placement: QueuePlacement): ReturnType<typeof addAlbumToQueue> => {
    if (!isTidalSearchPath) {
      return await (placement === 'next' ? insertAlbumNext : addAlbumToQueue)(albumId)
    }
    const trackUrls = getTidalSearchTrackUrls()
    return placement === 'next'
      ? await insertTracksNext(trackUrls)
      : await addTidalSearchAlbumToQueue(tidalSearchTitle, tidalSearchArtist, trackUrls)
  }

  const handleAddAlbumToQueue = async (placement: QueuePlacement): Promise<void> => {
    const queueResult = await requestAlbum(placement)
    showAddToQueueToast(queueResult.ok, placement)
    if (queueResult.ok) {
      albumQueueSuccessFlag.add(albumQueueKey)
    } else {
      albumQueueErrorFlag.add(albumQueueKey)
    }
  }

  const handleArtistClick = (): void => {
    void router.push({
      name: 'unified-artist',
      query: { name: album.value?.artist ?? '' },
    })
  }

  return {
    albumId,
    status,
    album,
    errorMessage,
    coverError,
    enrichment,
    albumEnrichmentLoading,
    albumEnrichmentError,
    queueSuccessUrls,
    queueErrorUrls,
    albumQueueSuccessFlag,
    albumQueueErrorFlag,
    albumQueueKey,
    onCoverError,
    handlePlayAlbum,
    handlePlayFromTrack,
    handlePlayOnlyTrack,
    handleAddTrackToQueue,
    handleAddAlbumToQueue,
    handleArtistClick,
  }
}
