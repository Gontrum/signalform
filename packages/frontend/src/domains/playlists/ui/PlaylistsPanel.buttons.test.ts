import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ref } from 'vue'
import type { Ref } from 'vue'
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import type { PlaylistTrack, SavedPlaylist } from '@/platform/api/playlistsApi'
import type { TidalPlaylist, TidalPlaylistTrack } from '@/platform/api/tidalPlaylistsApi'
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from '@/platform/ui/buttons'
import { setupTestEnv } from '@/test-utils'

const removeMock = vi.fn<(id: string) => Promise<void>>()

const expandedIdRef = ref<string | undefined>(undefined)
const tracksRef: Ref<readonly PlaylistTrack[]> = ref([])
const isTracksLoadingRef = ref(false)
const isRemovingTrackRef = ref(false)
const tidalPlayingIdRef = ref<string | undefined>(undefined)
const tidalExpandedIdRef = ref<string | undefined>(undefined)
const tidalTracksRef: Ref<readonly TidalPlaylistTrack[]> = ref([])
const tidalIsTracksLoadingRef = ref(false)

vi.mock('../shell/usePlaylists', () => ({
  usePlaylists: vi.fn(() => ({
    playlists: ref<readonly SavedPlaylist[]>([
      { id: 'a', name: 'Morning' },
      { id: 'b', name: 'Evening' },
    ]),
    isLoading: ref(false),
    isSaving: ref(false),
    error: ref(false),
    playlistDirMissing: ref(false),
    playlistGone: ref(false),
    expandedId: expandedIdRef,
    tracks: tracksRef,
    isTracksLoading: isTracksLoadingRef,
    isRemovingTrack: isRemovingTrackRef,
    hasMoreTracks: ref(true),
    fetchList: vi.fn(),
    save: vi.fn(),
    load: vi.fn(),
    remove: removeMock,
    rename: vi.fn(),
    toggleTracks: vi.fn(),
    loadMoreTracks: vi.fn(),
    removeTrack: vi.fn(),
  })),
}))

vi.mock('../shell/useTidalPlaylists', () => ({
  useTidalPlaylists: vi.fn(() => ({
    playlists: ref<readonly TidalPlaylist[]>([{ id: '3.0', name: 'Chill', coverArtUrl: '' }]),
    isLoading: ref(false),
    error: ref(false),
    playingId: tidalPlayingIdRef,
    expandedId: tidalExpandedIdRef,
    tracks: tidalTracksRef,
    trackCount: ref(1),
    isTracksLoading: tidalIsTracksLoadingRef,
    hasMoreTracks: ref(true),
    fetchList: vi.fn(),
    play: vi.fn(),
    toggleTracks: vi.fn(),
    loadMoreTracks: vi.fn(),
  })),
}))

import PlaylistsPanel from './PlaylistsPanel.vue'

const DELETE_PENDING_TOKENS =
  'flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors bg-error/10 text-error-content ring-1 ring-inset ring-error/30 -outline-offset-2'

type StyledElement = Pick<DOMWrapper<Element>, 'classes'>

const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

const sortedTokens = (...classStrings: readonly string[]): readonly string[] =>
  sorted(classStrings.join(' ').split(' '))

const sortedClasses = (element: StyledElement): readonly string[] => sorted(element.classes())

const button = (wrapper: VueWrapper, testId: string): Omit<DOMWrapper<Element>, 'exists'> =>
  wrapper.get(`[data-testid="${testId}"]`)

const deleteButtonClasses = (wrapper: VueWrapper): readonly (readonly string[])[] =>
  wrapper.findAll('[data-testid="playlist-delete-button"]').map(sortedClasses)

const clickDelete = async (wrapper: VueWrapper, row: number): Promise<void> => {
  await wrapper.findAll('[data-testid="playlist-delete-button"]')[row]?.trigger('click')
}

const expandPlaylists = (): void => {
  expandedIdRef.value = 'a'
  tracksRef.value = [{ index: 5, title: 'Bad', artist: 'U2', album: 'Fire', duration: 366 }]
  tidalExpandedIdRef.value = '3.0'
  tidalTracksRef.value = [
    { id: '3.0.5', position: 5, title: 'Layla', url: 'tidal://1.flc', coverArtUrl: 'art5' },
  ]
}

const NEUTRAL = sortedTokens(ICON_BUTTON_CLASS, '-outline-offset-2')
const PENDING = sortedTokens(DELETE_PENDING_TOKENS)

describe('PlaylistsPanel — button styles', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    removeMock.mockResolvedValue(undefined)
    expandedIdRef.value = undefined
    tracksRef.value = []
    isTracksLoadingRef.value = false
    isRemovingTrackRef.value = false
    tidalPlayingIdRef.value = undefined
    tidalExpandedIdRef.value = undefined
    tidalTracksRef.value = []
    tidalIsTracksLoadingRef.value = false
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('styles the save button as the shared primary button with the outer outline', async () => {
    const wrapper = mount(PlaylistsPanel)
    const save = button(wrapper, 'playlist-save-button')
    const expected = sortedTokens(BUTTON_PRIMARY_CLASS, 'shrink-0 whitespace-nowrap')

    expect(save.attributes('disabled')).toBeDefined()
    expect(sortedClasses(save)).toEqual(expected)

    await wrapper.get('[data-testid="playlist-name-input"]').setValue('Mix')

    expect(save.attributes('disabled')).toBeUndefined()
    expect(sortedClasses(save)).toEqual(expected)
    expect(save.classes()).not.toContain('-outline-offset-2')
  })

  it.each([
    'playlist-tracks-toggle',
    'playlist-rename-button',
    'playlist-load-button',
    'tidal-playlist-tracks-toggle',
    'tidal-playlist-play',
  ])('styles %s as a shared icon button, collapsed and expanded', async (testId) => {
    const wrapper = mount(PlaylistsPanel)
    expect(sortedClasses(button(wrapper, testId))).toEqual(NEUTRAL)

    expandPlaylists()
    await flushPromises()

    expect(sortedClasses(button(wrapper, testId))).toEqual(NEUTRAL)
  })

  it('keeps the Tidal play button a shared icon button while it is starting', () => {
    tidalPlayingIdRef.value = '3.0'
    const wrapper = mount(PlaylistsPanel)
    const play = button(wrapper, 'tidal-playlist-play')

    expect(play.attributes('disabled')).toBeDefined()
    expect(sortedClasses(play)).toEqual(NEUTRAL)
  })

  it('styles the rename pair as shared icon buttons that do not shrink', async () => {
    const wrapper = mount(PlaylistsPanel)
    await button(wrapper, 'playlist-rename-button').trigger('click')
    const expected = sortedTokens(ICON_BUTTON_CLASS, 'shrink-0 -outline-offset-2')

    expect(sortedClasses(button(wrapper, 'playlist-rename-confirm'))).toEqual(expected)
    expect(sortedClasses(button(wrapper, 'playlist-rename-cancel'))).toEqual(expected)
  })

  it.each([false, true])(
    'styles the track remove button as a shared icon button while removing is %s',
    (isRemoving) => {
      expandPlaylists()
      isRemovingTrackRef.value = isRemoving
      const wrapper = mount(PlaylistsPanel)
      const remove = button(wrapper, 'playlist-track-remove')

      expect(remove.attributes('disabled') !== undefined).toBe(isRemoving)
      expect(sortedClasses(remove)).toEqual(
        sortedTokens(ICON_BUTTON_CLASS, 'shrink-0 -outline-offset-2'),
      )
    },
  )

  it.each([false, true])(
    'styles both load-more buttons as shared secondary buttons while loading is %s',
    (isLoading) => {
      expandPlaylists()
      isTracksLoadingRef.value = isLoading
      tidalIsTracksLoadingRef.value = isLoading
      const wrapper = mount(PlaylistsPanel)

      const moreButtons = ['playlist-tracks-more', 'tidal-playlist-tracks-more'].map((testId) =>
        button(wrapper, testId),
      )
      const expected = sortedTokens(BUTTON_SECONDARY_CLASS, 'mt-1 w-full -outline-offset-2')

      expect(moreButtons.map((more) => more.attributes('disabled') !== undefined)).toEqual([
        isLoading,
        isLoading,
      ])
      expect(moreButtons.map(sortedClasses)).toEqual([expected, expected])
    },
  )

  it('keeps every delete button neutral at rest', () => {
    const classes = deleteButtonClasses(mount(PlaylistsPanel))

    expect(classes).toEqual([NEUTRAL, NEUTRAL])
    expect(classes.flat().filter((name) => name.includes('error'))).toEqual([])
  })

  it('turns only the armed delete button red until the confirmation times out', async () => {
    vi.useFakeTimers()
    const wrapper = mount(PlaylistsPanel)

    await clickDelete(wrapper, 0)
    expect(deleteButtonClasses(wrapper)).toEqual([PENDING, NEUTRAL])
    expect(deleteButtonClasses(wrapper)[0]).not.toContain('text-text-muted')
    const hint = wrapper.get('[data-testid="playlist-delete-confirm"]')
    expect(hint.classes()).toContain('text-error-content')
    expect(hint.classes()).not.toContain('text-error')

    await vi.advanceTimersByTimeAsync(2999)
    expect(deleteButtonClasses(wrapper)).toEqual([PENDING, NEUTRAL])

    await vi.advanceTimersByTimeAsync(1)
    expect(deleteButtonClasses(wrapper)).toEqual([NEUTRAL, NEUTRAL])
  })

  it('returns the delete button to neutral once the delete is confirmed', async () => {
    const wrapper = mount(PlaylistsPanel)

    await clickDelete(wrapper, 0)
    expect(deleteButtonClasses(wrapper)).toEqual([PENDING, NEUTRAL])
    await clickDelete(wrapper, 0)
    await flushPromises()

    expect(removeMock).toHaveBeenCalledExactlyOnceWith('a')
    expect(deleteButtonClasses(wrapper)).toEqual([NEUTRAL, NEUTRAL])
  })

  it('moves the danger state along when another row is armed', async () => {
    const wrapper = mount(PlaylistsPanel)

    await clickDelete(wrapper, 0)
    await clickDelete(wrapper, 1)

    expect(deleteButtonClasses(wrapper)).toEqual([NEUTRAL, PENDING])
  })

  it('fills only the save button with the accent colour when everything is open', async () => {
    expandPlaylists()
    const wrapper = mount(PlaylistsPanel)
    await button(wrapper, 'playlist-import-toggle').trigger('click')
    expect(wrapper.find('[data-testid="playlist-import-submit"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="playlist-track-remove"]').exists()).toBe(true)

    const filled = wrapper
      .findAll('button')
      .filter((element) => element.classes().includes('bg-accent-fill'))
      .map((element) => element.attributes('data-testid'))

    expect(filled).toEqual(['playlist-save-button'])
  })
})
