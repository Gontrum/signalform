import { describe, expect, it } from 'vitest'
import { getMessage, type MessageKey } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'
import type { QueueTrack } from '@signalform/shared'
import {
  createAlsoAvailableText,
  createTrackAnnouncement,
  getTrackPlaybackState,
  mapQueueTracksToQueuePreview,
  validateSeekPosition,
  validateVolumeLevel,
} from './service'
import type { TrackInfo } from './types'

const english: SourceTranslator = (key) => getMessage('en', key)
const german: SourceTranslator = (key) => getMessage('de', key)

const inBothLanguages = (key: MessageKey | null): readonly string[] =>
  key === null ? [] : [english(key), german(key)]

const trackWith = (
  source: TrackInfo['source'],
  availableSources: TrackInfo['availableSources'],
): TrackInfo => ({
  id: 'track-1',
  title: 'Blue in Green',
  artist: 'Miles Davis',
  album: 'Kind of Blue',
  url: 'source:track-1',
  source,
  availableSources,
})

const namedTrack = (title: string, artist: string): TrackInfo => ({
  id: 'track-2',
  title,
  artist,
  album: 'L.A. Woman',
  url: 'local:track-2',
})

const queueWithCurrentAt = (currentIndex: number): readonly QueueTrack[] =>
  ['delta', 'alpha', 'echo', 'charlie', 'bravo'].map((name, index) => ({
    id: `id-${name}`,
    position: index + 1,
    title: `Title ${name}`,
    artist: `Artist ${name}`,
    album: 'Album',
    duration: 180,
    isCurrent: index === currentIndex,
  }))

describe('mapQueueTracksToQueuePreview', () => {
  it('keeps only the tracks after a current track in the middle of the queue', () => {
    const preview = mapQueueTracksToQueuePreview(queueWithCurrentAt(2))

    expect(preview).toEqual([
      { id: 'id-charlie', title: 'Title charlie', artist: 'Artist charlie' },
      { id: 'id-bravo', title: 'Title bravo', artist: 'Artist bravo' },
    ])

    const ids = preview.map((item) => item.id)
    expect(ids).not.toContain('id-delta')
    expect(ids).not.toContain('id-alpha')
    expect(ids).not.toContain('id-echo')
  })

  it('returns nothing when the current track is the last one', () => {
    expect(mapQueueTracksToQueuePreview(queueWithCurrentAt(4))).toEqual([])
  })

  it('returns every remaining track when the current track is the first one', () => {
    expect(mapQueueTracksToQueuePreview(queueWithCurrentAt(0)).map((item) => item.id)).toEqual([
      'id-alpha',
      'id-echo',
      'id-charlie',
      'id-bravo',
    ])
  })

  it('returns every track when none is current', () => {
    expect(mapQueueTracksToQueuePreview(queueWithCurrentAt(-1)).map((item) => item.id)).toEqual([
      'id-delta',
      'id-alpha',
      'id-echo',
      'id-charlie',
      'id-bravo',
    ])
  })

  it('returns nothing for an empty queue', () => {
    expect(mapQueueTracksToQueuePreview([])).toEqual([])
  })
})

describe('createTrackAnnouncement', () => {
  it('builds the whole sentence from the catalog in both languages', () => {
    const track = namedTrack('Riders on the Storm', 'The Doors')

    expect(createTrackAnnouncement(english, track)).toBe(
      'Now playing: Riders on the Storm by The Doors',
    )
    expect(createTrackAnnouncement(german, track)).toBe(
      'Läuft jetzt: Riders on the Storm von The Doors',
    )
  })

  it('puts the title and the artist in their own slots, not swapped', () => {
    expect(createTrackAnnouncement(english, namedTrack('Alabama', 'Song'))).toBe(
      'Now playing: Alabama by Song',
    )
    expect(createTrackAnnouncement(english, namedTrack('Song', 'Alabama'))).toBe(
      'Now playing: Song by Alabama',
    )
    expect(createTrackAnnouncement(german, namedTrack('Alabama', 'Song'))).toBe(
      'Läuft jetzt: Alabama von Song',
    )
    expect(createTrackAnnouncement(german, namedTrack('Song', 'Alabama'))).toBe(
      'Läuft jetzt: Song von Alabama',
    )
  })

  it('leaves no placeholder behind when a field is empty', () => {
    const track = namedTrack('', '')

    expect(createTrackAnnouncement(english, track)).toBe('Now playing:  by ')
    expect(createTrackAnnouncement(german, track)).toBe('Läuft jetzt:  von ')
  })

  it('announces nothing without a track', () => {
    expect(createTrackAnnouncement(english, null)).toBe('')
    expect(createTrackAnnouncement(german, null)).toBe('')
  })
})

describe('createAlsoAvailableText', () => {
  it('names the single other source', () => {
    const track = trackWith('local', [
      { source: 'local', url: 'local:1' },
      { source: 'qobuz', url: 'qobuz:1' },
    ])

    expect(createAlsoAvailableText(english, track)).toBe('Also available on: Qobuz')
  })

  it('lists two other sources in the order they arrive', () => {
    const track = trackWith('local', [
      { source: 'tidal', url: 'tidal:1' },
      { source: 'local', url: 'local:1' },
      { source: 'qobuz', url: 'qobuz:1' },
    ])

    expect(createAlsoAvailableText(english, track)).toBe('Also available on: Tidal, Qobuz')
  })

  it('lists three other sources in the order they arrive', () => {
    const track = trackWith('qobuz', [
      { source: 'tidal', url: 'tidal:1' },
      { source: 'unknown', url: 'unknown:1' },
      { source: 'qobuz', url: 'qobuz:1' },
      { source: 'local', url: 'local:1' },
    ])

    expect(createAlsoAvailableText(english, track)).toBe('Also available on: Tidal, Unknown, Local')
  })

  it('builds a different sentence per translator', () => {
    const track = trackWith('local', [
      { source: 'local', url: 'local:1' },
      { source: 'qobuz', url: 'qobuz:1' },
      { source: 'tidal', url: 'tidal:1' },
    ])

    expect(createAlsoAvailableText(english, track)).toBe('Also available on: Qobuz, Tidal')
    expect(createAlsoAvailableText(german, track)).toBe('Auch verfügbar auf: Qobuz, Tidal')
  })

  it('translates an unknown source instead of leaking a key or undefined', () => {
    const track = trackWith('local', [
      { source: 'local', url: 'local:1' },
      { source: 'unknown', url: 'unknown:1' },
    ])

    expect(createAlsoAvailableText(english, track)).toBe('Also available on: Unknown')
    expect(createAlsoAvailableText(german, track)).toBe('Auch verfügbar auf: Unbekannt')
  })

  it('returns an empty text when every entry is the current source', () => {
    const track = trackWith('qobuz', [
      { source: 'qobuz', url: 'qobuz:1' },
      { source: 'qobuz', url: 'qobuz:2' },
    ])

    expect(createAlsoAvailableText(english, track)).toBe('')
    expect(createAlsoAvailableText(german, track)).toBe('')
  })

  it('returns an empty text for a single source, no sources and no track', () => {
    expect(
      createAlsoAvailableText(english, trackWith('qobuz', [{ source: 'qobuz', url: 'q' }])),
    ).toBe('')
    expect(createAlsoAvailableText(english, trackWith('qobuz', undefined))).toBe('')
    expect(createAlsoAvailableText(english, null)).toBe('')
  })
})

describe('getTrackPlaybackState', () => {
  const url = 'tidal://123.flc'
  const playing = { currentTrackUrl: url, isPlaying: true, isPaused: false }
  const paused = { currentTrackUrl: url, isPlaying: false, isPaused: true }
  const stopped = { currentTrackUrl: url, isPlaying: false, isPaused: false }

  it('returns playing for the current track while it plays', () => {
    expect(getTrackPlaybackState(url, playing)).toBe('playing')
  })

  it('returns paused for the current track while it is paused', () => {
    expect(getTrackPlaybackState(url, paused)).toBe('paused')
  })

  it('returns undefined for the current track once playback stopped', () => {
    expect(getTrackPlaybackState(url, stopped)).toBeUndefined()
  })

  it.each([playing, paused])('returns undefined for another url (%o)', (playback) => {
    expect(getTrackPlaybackState('tidal://456.flc', playback)).toBeUndefined()
  })

  it.each([playing, paused])('never matches two empty urls (%o)', (playback) => {
    expect(getTrackPlaybackState('', { ...playback, currentTrackUrl: '' })).toBeUndefined()
  })

  it.each([playing, paused])('returns undefined without a current track (%o)', (playback) => {
    expect(getTrackPlaybackState(url, { ...playback, currentTrackUrl: undefined })).toBeUndefined()
  })
})

describe('validateVolumeLevel', () => {
  it.each([0, 1, 50, 100])('accepts %d', (level) => {
    expect(validateVolumeLevel(level)).toBeNull()
  })

  it.each([-1, 101])('rejects %d with the allowed range', (level) => {
    expect(inBothLanguages(validateVolumeLevel(level))).toEqual([
      'Volume: must be 0 to 100',
      'Lautstärke: nur 0 bis 100 möglich',
    ])
  })
})

describe('validateSeekPosition', () => {
  it.each([0, 90, 180])('accepts %d seconds in a track of 180 seconds', (seconds) => {
    expect(validateSeekPosition(seconds, 180)).toBeNull()
  })

  it.each([-1, 181])('rejects %d seconds as outside a track of 180 seconds', (seconds) => {
    expect(inBothLanguages(validateSeekPosition(seconds, 180))).toEqual([
      'Seek: position outside the track',
      'Spulen: Position außerhalb des Titels',
    ])
  })

  it.each([null, 0, -5])('rejects any position when the duration is %s', (duration) => {
    expect(inBothLanguages(validateSeekPosition(0, duration))).toEqual([
      'Seek: track length unknown',
      'Spulen: Titellänge unbekannt',
    ])
  })
})
