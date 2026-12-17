import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { err, ok } from '@signalform/shared'
import SearchResultsList from './SearchResultsList.vue'
import { chooseFromQueueMenu, createTestRouter, setupTestEnv } from '@/test-utils'
import { usePlaybackStore } from '@/domains/playback/shell/usePlaybackStore'
import { pausePlayback, resumePlayback } from '@/platform/api/playbackApi'
import { addToQueue } from '@/platform/api/queueApi'
import type { TrackResult } from '../core/types'

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  const { ok } = await import('@signalform/shared')
  return {
    ...(await mockPlaybackApiModule()),
    pausePlayback: vi.fn().mockResolvedValue(ok(undefined)),
    resumePlayback: vi.fn().mockResolvedValue(ok(undefined)),
  }
})

vi.mock('@/platform/api/queueApi', () => ({
  addToQueue: vi.fn(),
  getQueue: vi.fn().mockResolvedValue({ ok: false, error: { type: 'NETWORK_ERROR', message: '' } }),
}))

const teardrop: TrackResult = {
  id: 'file:///music/teardrop.flac',
  title: 'Teardrop',
  artist: 'Massive Attack',
  album: 'Mezzanine',
  duration: 330,
  source: 'local',
  url: 'file:///music/teardrop.flac',
}

const angel: TrackResult = {
  id: 'tidal://222.flc',
  title: 'Angel',
  artist: 'Massive Attack',
  album: 'Mezzanine',
  source: 'tidal',
  url: 'tidal://222.flc',
}

const withoutUrl: TrackResult = { ...angel, id: 'no-url', title: 'Risingson', url: '' }

const currentFromLms = (track: TrackResult): Readonly<Record<string, unknown>> => ({
  id: '4711',
  title: track.title,
  artist: track.artist,
  album: track.album,
  url: track.url,
  source: track.source,
})

const mountRows = async (
  state: Readonly<Record<string, unknown>> = {},
  results: readonly TrackResult[] = [teardrop, angel],
): Promise<VueWrapper> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(SearchResultsList, { props: { results }, global: { plugins: [router] } })
  await flushPromises()
  usePlaybackStore().$patch(state)
  await nextTick()
  return wrapper
}

const inRow = (wrapper: VueWrapper, track: TrackResult, testid: string): DOMWrapper<Element> =>
  wrapper.find(`[data-testid="result-item-${track.id}"] [data-testid="${testid}"]`)

const row = (wrapper: VueWrapper, track: TrackResult): DOMWrapper<Element> =>
  inRow(wrapper, track, 'track-row-play')

const playbackEffects = (wrapper: VueWrapper): Readonly<Record<string, unknown>> => ({
  play: wrapper.emitted('play'),
  pause: vi.mocked(pausePlayback).mock.calls.length,
  resume: vi.mocked(resumePlayback).mock.calls.length,
})

const NO_EFFECTS = { play: undefined, pause: 0, resume: 0 }

describe('SearchResultsList — track rows', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    vi.mocked(addToQueue).mockResolvedValue(ok(undefined))
  })

  it('is a plain list with one item per track and no listbox roles', async () => {
    const wrapper = await mountRows()
    const list = wrapper.get('ul[data-testid="results-list"]')

    expect([...list.element.children].map((child) => child.tagName)).toEqual(['LI', 'LI'])
    expect(wrapper.find('[role="listbox"], [role="option"], [aria-selected]').exists()).toBe(false)
    expect(list.findAll('button')).toHaveLength(4)
  })

  it('emits play with the track of the clicked row only', async () => {
    const wrapper = await mountRows()

    await row(wrapper, angel).trigger('click')

    expect(playbackEffects(wrapper)).toEqual({ ...NO_EFFECTS, play: [[angel]] })
    expect(addToQueue).not.toHaveBeenCalled()
  })

  it('adds only to the queue when "Add to end of queue" is chosen', async () => {
    const wrapper = await mountRows()

    await chooseFromQueueMenu(inRow(wrapper, angel, 'track-row-menu'), 'add-to-end')

    expect(vi.mocked(addToQueue).mock.calls).toEqual([[angel.url]])
    expect(playbackEffects(wrapper)).toEqual(NO_EFFECTS)
  })

  it.each([
    { name: 'playing', state: { isPlaying: true, isPaused: false }, expected: { pause: 1 } },
    { name: 'paused', state: { isPlaying: false, isPaused: true }, expected: { resume: 1 } },
  ])(
    'marks the $name track LMS reports under its own id, and a click pauses or resumes it',
    async ({ state, expected }) => {
      const wrapper = await mountRows({ ...state, currentTrack: currentFromLms(angel) })

      expect(row(wrapper, angel).attributes('aria-current')).toBe('true')
      expect(row(wrapper, teardrop).attributes('aria-current')).toBeUndefined()

      await row(wrapper, angel).trigger('click')

      expect(playbackEffects(wrapper)).toEqual({ ...NO_EFFECTS, ...expected })
    },
  )

  it('plays the current track again once playback is stopped', async () => {
    const wrapper = await mountRows({
      isPlaying: false,
      isPaused: false,
      currentTrack: currentFromLms(angel),
    })

    expect(row(wrapper, angel).attributes('aria-current')).toBeUndefined()
    await row(wrapper, angel).trigger('click')

    expect(playbackEffects(wrapper)).toEqual({ ...NO_EFFECTS, play: [[angel]] })
  })

  it('does not take two missing urls for the same track', async () => {
    const wrapper = await mountRows(
      { isPlaying: true, isPaused: false, currentTrack: currentFromLms(withoutUrl) },
      [withoutUrl],
    )

    expect(row(wrapper, withoutUrl).attributes('aria-current')).toBeUndefined()
  })

  it.each([
    { name: 'another', isPlaying: true, isPaused: false, clicked: teardrop },
    { name: 'the playing', isPlaying: true, isPaused: false, clicked: angel },
    { name: 'the paused', isPlaying: false, isPaused: true, clicked: angel },
  ])(
    'ignores a click on $name row while loading, but still queues',
    async ({ isPlaying, isPaused, clicked }) => {
      const wrapper = await mountRows({
        isPlaying,
        isPaused,
        isLoading: true,
        currentTrack: currentFromLms(angel),
      })

      await row(wrapper, clicked).trigger('click')
      await chooseFromQueueMenu(inRow(wrapper, clicked, 'track-row-menu'), 'add-to-end')

      expect(playbackEffects(wrapper)).toEqual(NO_EFFECTS)
      expect(vi.mocked(addToQueue).mock.calls).toEqual([[clicked.url]])
    },
  )

  it('shows only the tapped row as pending, and a later load elsewhere revives nothing', async () => {
    const wrapper = await mountRows()
    const store = usePlaybackStore()
    const busyRows = (): readonly (string | undefined)[] =>
      [teardrop, angel].map((track) => row(wrapper, track).attributes('aria-busy'))

    await row(wrapper, angel).trigger('click')
    store.$patch({ isLoading: true })
    await nextTick()
    expect(busyRows()).toEqual([undefined, 'true'])

    store.$patch({ isLoading: false })
    await nextTick()
    expect(busyRows()).toEqual([undefined, undefined])

    store.$patch({ isLoading: true })
    await nextTick()
    expect(busyRows()).toEqual([undefined, undefined])
  })

  it.each([
    { name: 'success', result: ok(undefined), shown: 'queue-menu-success' },
    {
      name: 'error',
      result: err({ type: 'NETWORK_ERROR' as const, message: 'refused' }),
      shown: 'queue-menu-error',
    },
  ])('shows the queue $name on the clicked row only', async ({ result, shown }) => {
    vi.mocked(addToQueue).mockResolvedValue(result)
    const wrapper = await mountRows()

    await chooseFromQueueMenu(inRow(wrapper, angel, 'track-row-menu'), 'add-to-end')
    await flushPromises()

    expect(inRow(wrapper, angel, shown).exists()).toBe(true)
    expect(inRow(wrapper, teardrop, shown).exists()).toBe(false)
    expect(inRow(wrapper, teardrop, 'queue-menu-dots').exists()).toBe(true)
  })

  it.each([
    {
      language: 'en',
      list: 'Search results',
      actions: ['Play', 'Pause'],
    },
    {
      language: 'de',
      list: 'Suchergebnisse',
      actions: ['Abspielen', 'Pause'],
    },
  ] as const)('names the list and its rows in $language', async ({ language, list, actions }) => {
    setupTestEnv().setLanguage(language)
    const wrapper = await mountRows({
      isPlaying: true,
      isPaused: false,
      currentTrack: currentFromLms(angel),
    })

    expect(wrapper.get('[data-testid="results-list"]').attributes('aria-label')).toBe(list)
    expect(
      wrapper.findAll('[data-testid="track-row-action"]').map((action) => action.text()),
    ).toEqual(actions)
  })
})
