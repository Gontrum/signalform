/**
 * The add-to-queue button's accessible name interpolates the album title into
 * the translated template. Own file so AlbumActionButtons.test.ts stays about
 * sizing and test-ids.
 */
import { describe, it, expect } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import AlbumActionButtons from './AlbumActionButtons.vue'
import { setupTestEnv } from '@/test-utils'
import type { Language } from '@/types/i18n'

const mountWithTitle = (
  albumTitle: string,
  albumId: string,
  albumArtist = 'Pink Floyd',
): VueWrapper =>
  mount(AlbumActionButtons, {
    props: {
      albumId,
      albumTitle,
      albumArtist,
      playState: 'idle',
      queueState: 'idle',
      showGoToArtist: true,
    },
  })

const mountButtons = (
  language: Language,
  albumTitle: string,
  albumId = '42',
  albumArtist = 'Pink Floyd',
): VueWrapper => {
  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)

  return mountWithTitle(albumTitle, albumId, albumArtist)
}

const queueLabelOf = (wrapper: VueWrapper, albumId = '42'): string | undefined =>
  wrapper.find(`[data-testid="album-menu-${albumId}"]`).attributes('aria-label')

describe('AlbumActionButtons — translated menu label', () => {
  it('interpolates the album title into the English template', () => {
    expect(queueLabelOf(mountButtons('en', 'Dark Side of the Moon'))).toBe(
      'More options for Dark Side of the Moon',
    )
  })

  it('interpolates the album title into the German template', () => {
    expect(queueLabelOf(mountButtons('de', 'Dark Side of the Moon'))).toBe(
      'Weitere Optionen für Dark Side of the Moon',
    )
  })

  it('gives two albums distinct English labels', () => {
    expect(queueLabelOf(mountButtons('en', 'The Wall', '1'), '1')).toBe('More options for The Wall')
    expect(queueLabelOf(mountButtons('en', 'Animals', '2'), '2')).toBe('More options for Animals')
  })

  it('gives two albums distinct German labels', () => {
    expect(queueLabelOf(mountButtons('de', 'The Wall', '1'), '1')).toBe(
      'Weitere Optionen für The Wall',
    )
    expect(queueLabelOf(mountButtons('de', 'Animals', '2'), '2')).toBe(
      'Weitere Optionen für Animals',
    )
  })

  it('follows a language switch made after mount', async () => {
    const i18nStore = setupTestEnv()
    const wrapper = mountWithTitle('Wish You Were Here', '42')

    expect(queueLabelOf(wrapper)).toBe('More options for Wish You Were Here')

    i18nStore.setLanguage('de')
    await nextTick()

    expect(queueLabelOf(wrapper)).toBe('Weitere Optionen für Wish You Were Here')
  })
})

const playLabelOf = (wrapper: VueWrapper, albumId = '42'): string | undefined =>
  wrapper.find(`[data-testid="play-album-button-${albumId}"]`).attributes('aria-label')

const goToArtistLabelOf = (wrapper: VueWrapper, albumId = '42'): string | undefined =>
  wrapper.find(`[data-testid="go-to-artist-button-${albumId}"]`).attributes('aria-label')

describe('AlbumActionButtons — translated play label', () => {
  it('interpolates the album title into the English template', () => {
    expect(playLabelOf(mountButtons('en', 'The Wall'))).toBe('Play album The Wall')
  })

  it('puts the album title behind the caption in German', () => {
    expect(playLabelOf(mountButtons('de', 'The Wall'))).toBe('Album abspielen: The Wall')
  })

  it('gives two albums distinct German play labels', () => {
    expect(playLabelOf(mountButtons('de', 'The Wall', '1'), '1')).toBe('Album abspielen: The Wall')
    expect(playLabelOf(mountButtons('de', 'Animals', '2'), '2')).toBe('Album abspielen: Animals')
  })

  // The visible caption is a separate key and must stay verb-only.
  it('keeps the visible play caption free of the album title', () => {
    const wrapper = mountButtons('de', 'The Wall')

    expect(wrapper.find('[data-testid="play-album-text"]').text()).toBe('Album abspielen')
  })
})

describe('AlbumActionButtons — translated go-to-artist label', () => {
  it('interpolates the artist into the English template', () => {
    expect(goToArtistLabelOf(mountButtons('en', 'Mezzanine', '42', 'Massive Attack'))).toBe(
      'Go to artist Massive Attack',
    )
  })

  it('interpolates the artist into the German template', () => {
    expect(goToArtistLabelOf(mountButtons('de', 'Mezzanine', '42', 'Massive Attack'))).toBe(
      'Zum Künstler Massive Attack',
    )
  })

  it('gives two artists distinct German labels', () => {
    expect(goToArtistLabelOf(mountButtons('de', 'Mezzanine', '1', 'Massive Attack'), '1')).toBe(
      'Zum Künstler Massive Attack',
    )
    expect(goToArtistLabelOf(mountButtons('de', 'The Wall', '2', 'Pink Floyd'), '2')).toBe(
      'Zum Künstler Pink Floyd',
    )
  })

  it('keeps the visible go-to-artist caption free of the artist name', () => {
    const wrapper = mountButtons('de', 'Mezzanine', '42', 'Massive Attack')

    expect(wrapper.find('[data-testid="go-to-artist-button-42"]').text()).toBe('Zum Künstler')
  })
})

const queueCaptionOf = (wrapper: VueWrapper): string =>
  wrapper.find('[data-testid="album-menu-text"]').text()

describe('AlbumActionButtons — visible add-to-queue caption', () => {
  const mountLarge = (albumTitle = 'Mezzanine'): VueWrapper =>
    mount(AlbumActionButtons, {
      props: {
        albumId: '42',
        albumTitle,
        albumArtist: 'Massive Attack',
        playState: 'idle',
        queueState: 'idle',
        size: 'large',
      },
    })

  it.each([
    ['en', 'Add album Ca$$h to queue'],
    ['de', 'Album Ca$$h zur Warteschlange hinzufügen'],
  ] as const)('names the labelled button after its caption in %s', (language, expected) => {
    setupTestEnv().setLanguage(language)
    const wrapper = mountLarge('Ca$$h')

    expect(wrapper.get('[data-testid="album-menu"]').attributes('aria-label')).toBe(expected)
  })

  it('shows exactly the catalogue value and follows a language switch', async () => {
    const i18nStore = setupTestEnv()
    const wrapper = mountLarge()

    expect(queueCaptionOf(wrapper)).toBe('Queue')

    i18nStore.setLanguage('de')
    await nextTick()

    expect(queueCaptionOf(wrapper)).toBe('Warteschlange')
  })
})

describe('AlbumActionButtons — accessible names contain the visible captions', () => {
  it.each([
    ['en', 'Play album', 'Queue', 'Go to artist'],
    ['de', 'Album abspielen', 'Warteschlange', 'Zum Künstler'],
  ] as const)('in %s', (language, play, queue, goToArtist) => {
    setupTestEnv().setLanguage(language)
    const wrapper = mount(AlbumActionButtons, {
      props: {
        albumId: '42',
        albumTitle: 'Mezzanine',
        albumArtist: 'Massive Attack',
        playState: 'idle',
        queueState: 'idle',
        showGoToArtist: true,
        size: 'large',
      },
    })
    const captionAndName = (testId: string): readonly [string, string] => {
      const button = wrapper.get(`[data-testid="${testId}"]`)
      return [button.text(), button.attributes('aria-label')?.toLowerCase() ?? '']
    }

    const [playCaption, playName] = captionAndName('play-album-button')
    expect(playCaption).toBe(play)
    expect(playName).toContain(play.toLowerCase())

    const [queueCaption, queueName] = captionAndName('album-menu')
    expect(queueCaption).toBe(queue)
    expect(queueName).toContain(queue.toLowerCase())

    const [artistCaption, artistName] = captionAndName('go-to-artist-button')
    expect(artistCaption).toBe(goToArtist)
    expect(artistName).toContain(goToArtist.toLowerCase())
  })
})
