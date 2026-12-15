import { describe, expect, it } from 'vitest'
import { getPlaybackFromTrack } from './service'
import type { AlbumDetailResponse, AlbumTrack } from './types'

const audioQuality = {
  format: 'FLAC',
  bitrate: 1411000,
  sampleRate: 44100,
  lossless: true,
} as const

const urlOf = (trackNumber: number): string => `file:///music/${String(trackNumber)}.flac`

const makeAlbum = (
  urls: ReadonlyArray<string>,
  overrides: Partial<AlbumDetailResponse> = {},
  trackOverrides: Partial<AlbumTrack> = {},
): AlbumDetailResponse => ({
  id: '42',
  title: 'Mezzanine',
  artist: 'Massive Attack',
  releaseYear: 1998,
  coverArtUrl: 'http://localhost:9000/music/42/cover.jpg',
  tracks: urls.map((url, index) => ({
    id: `id-${String(index + 1)}`,
    trackNumber: index + 1,
    title: `Title ${String(index + 1)}`,
    artist: `Artist ${String(index + 1)}`,
    duration: 61 + index,
    url,
    audioQuality,
    ...trackOverrides,
  })),
  ...overrides,
})

const urlsFrom = (album: AlbumDetailResponse, index: number): ReadonlyArray<string> | undefined => {
  const playback = getPlaybackFromTrack(album, index)
  return playback && [playback.track.url, ...playback.followingUrls]
}

describe('getPlaybackFromTrack', () => {
  it('returns the tapped track and everything behind it', () => {
    expect(getPlaybackFromTrack(makeAlbum([1, 2, 3, 4].map(urlOf)), 1)).toEqual({
      track: {
        id: 'id-2',
        title: 'Title 2',
        artist: 'Artist 2',
        album: 'Mezzanine',
        url: urlOf(2),
        duration: 62,
        source: 'local',
        audioQuality,
        coverArtUrl: 'http://localhost:9000/music/42/cover.jpg',
      },
      followingUrls: [urlOf(3), urlOf(4)],
    })
  })

  it('returns no following urls for the last track', () => {
    expect(urlsFrom(makeAlbum([1, 2, 3].map(urlOf)), 2)).toEqual([urlOf(3)])
  })

  it('keeps the tapped track when an earlier one has no url', () => {
    expect(urlsFrom(makeAlbum([urlOf(1), '', urlOf(3), urlOf(4)]), 2)).toEqual([urlOf(3), urlOf(4)])
  })

  it('skips a later track without url', () => {
    expect(urlsFrom(makeAlbum([urlOf(1), urlOf(2), '', urlOf(4)]), 1)).toEqual([urlOf(2), urlOf(4)])
  })

  it('returns undefined when the tapped track has no url', () => {
    expect(getPlaybackFromTrack(makeAlbum([urlOf(1), '', urlOf(3)]), 1)).toBeUndefined()
  })

  it.each([-1, 2])('returns undefined for index %i outside of two tracks', (index) => {
    expect(getPlaybackFromTrack(makeAlbum([1, 2].map(urlOf)), index)).toBeUndefined()
  })

  it('keeps duplicate urls and starts at the tapped occurrence', () => {
    const album = makeAlbum([1, 2, 1, 3, 1].map(urlOf))

    expect(getPlaybackFromTrack(album, 2)?.track.id).toBe('id-3')
    expect(urlsFrom(album, 2)).toEqual([urlOf(1), urlOf(3), urlOf(1)])
  })

  it('fills up to 500 playable tracks across gaps', () => {
    const urls = Array.from({ length: 1200 }, (_, index) => (index % 2 === 0 ? urlOf(index) : ''))
    const result = urlsFrom(makeAlbum(urls), 10)

    expect(result).toEqual(Array.from({ length: 500 }, (_, offset) => urlOf(10 + offset * 2)))
  })

  it('falls back to the album artist when the track has none', () => {
    const album = makeAlbum([urlOf(1)], {}, { artist: '' })

    expect(getPlaybackFromTrack(album, 0)?.track.artist).toBe('Massive Attack')
  })

  it('turns a null cover into undefined', () => {
    const playback = getPlaybackFromTrack(makeAlbum([urlOf(1)], { coverArtUrl: null }), 0)

    expect(playback?.track.url).toBe(urlOf(1))
    expect(playback?.track.coverArtUrl).toBeUndefined()
  })

  it.each([
    ['file:///music/1.flac', 'local'],
    ['qobuz://1.flac', 'qobuz'],
    ['tidal://1.flc', 'tidal'],
    ['https://example.com/1.mp3', 'unknown'],
  ])('derives the source of %s as %s', (url, source) => {
    expect(getPlaybackFromTrack(makeAlbum([url]), 0)?.track.source).toBe(source)
  })
})
