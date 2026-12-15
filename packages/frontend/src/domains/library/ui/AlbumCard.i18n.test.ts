/**
 * AlbumCard — three accessible names: the navigate region takes its own from
 * the visible title and artist, the play and add-to-queue buttons interpolate
 * the title into a translated label.
 *
 * Own file so AlbumCard.test.ts stays about the hover-overlay hit-testing
 * rules it was written to guard.
 */
import { describe, it, expect } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import AlbumCard from './AlbumCard.vue'
import type { LibraryAlbum } from '@/domains/library/core/types'
import { setupTestEnv } from '@/test-utils'
import type { Language } from '@/types/i18n'

const makeAlbum = (title: string, artist: string, id: string): LibraryAlbum => ({
  id,
  title,
  artist,
  releaseYear: 1973,
  coverArtUrl: `http://localhost:9000/music/${id}/cover.jpg`,
})

const mountCard = (language: Language, album: LibraryAlbum): VueWrapper => {
  const i18nStore = setupTestEnv()
  i18nStore.setLanguage(language)

  return mount(AlbumCard, { props: { album } })
}

const labelOf = (wrapper: VueWrapper, testId: string): string | undefined =>
  wrapper.find(`[data-testid="${testId}"]`).attributes('aria-label')

const navigateCaptions = (wrapper: VueWrapper): readonly string[] =>
  wrapper.findAll('[data-testid="album-navigate-button"] p').map((line) => line.text())

const playLabel = (wrapper: VueWrapper): string | undefined => labelOf(wrapper, 'play-album-button')

const queueLabel = (wrapper: VueWrapper): string | undefined =>
  labelOf(wrapper, 'add-album-to-queue-button')

describe('AlbumCard — navigate region named by its content', () => {
  it.each([['en'], ['de']] as const)(
    'shows title then artist without an overriding label in %s',
    (language) => {
      const wrapper = mountCard(language, makeAlbum('Animals', 'Pink Floyd', '1'))

      expect(labelOf(wrapper, 'album-navigate-button')).toBeUndefined()
      expect(navigateCaptions(wrapper)).toEqual(['Animals', 'Pink Floyd'])
    },
  )

  it('is still named by the title when the artist is missing', () => {
    const wrapper = mountCard('en', makeAlbum('Animals', '', '1'))

    expect(labelOf(wrapper, 'album-navigate-button')).toBeUndefined()
    expect(wrapper.find('[data-testid="album-navigate-button"]').text()).toBe('Animals')
  })
})

describe('AlbumCard — translated overlay button labels', () => {
  it('names the play and queue buttons in English', () => {
    const wrapper = mountCard('en', makeAlbum('The Wall', 'Pink Floyd', '1'))

    expect(playLabel(wrapper)).toBe('Play album The Wall')
    expect(queueLabel(wrapper)).toBe('Add album The Wall to queue')
  })

  it('names the play and queue buttons in German', () => {
    const wrapper = mountCard('de', makeAlbum('The Wall', 'Pink Floyd', '1'))

    expect(playLabel(wrapper)).toBe('Album abspielen: The Wall')
    expect(queueLabel(wrapper)).toBe('Album The Wall zur Warteschlange hinzufügen')
  })

  it('gives two albums distinct German play labels', () => {
    expect(playLabel(mountCard('de', makeAlbum('The Wall', 'Pink Floyd', '1')))).toBe(
      'Album abspielen: The Wall',
    )
    expect(playLabel(mountCard('de', makeAlbum('Mezzanine', 'Massive Attack', '2')))).toBe(
      'Album abspielen: Mezzanine',
    )
  })

  it('follows a language switch made after mount', async () => {
    const i18nStore = setupTestEnv()
    const wrapper = mount(AlbumCard, { props: { album: makeAlbum('Animals', 'Pink Floyd', '1') } })

    expect(playLabel(wrapper)).toBe('Play album Animals')

    i18nStore.setLanguage('de')
    await nextTick()

    expect(playLabel(wrapper)).toBe('Album abspielen: Animals')
  })
})
