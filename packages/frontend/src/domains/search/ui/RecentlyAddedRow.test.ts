import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import type { LibraryAlbum } from '@/domains/library/core/types'
import { setupTestEnv } from '@/test-utils'
import RecentlyAddedRow from './RecentlyAddedRow.vue'

const album = (id: string, title: string, artist: string, coverArtUrl: string): LibraryAlbum => ({
  id,
  title,
  artist,
  releaseYear: null,
  coverArtUrl,
})

const ALBUMS = [
  album('7', 'Zebra Crossing', 'Nova Vale', '/covers/7.jpg'),
  album('3', 'Anthem', 'Kite Harbor', '/covers/3.jpg'),
  album('5', 'No Cover', 'Mira North', ''),
]

const LIST = '[data-testid="recently-added-list"]'
const BUTTON = '[data-testid="recently-added-album"]'
const COVER = '[data-testid="recently-added-cover"]'
const FALLBACK = '[data-testid="recently-added-cover-fallback"]'
const PLACEHOLDERS = '[data-testid="recently-added-placeholders"]'

const mountRow = (isLoading = false): VueWrapper =>
  mount(RecentlyAddedRow, { props: { albums: isLoading ? [] : ALBUMS, isLoading } })

describe('RecentlyAddedRow', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it.each([
    ['en', 'Recently added'],
    ['de', 'Kürzlich hinzugefügt'],
  ] as const)('names the section by its heading in %s', (language, text) => {
    useI18nStore().setLanguage(language)
    const wrapper = mountRow()
    const heading = wrapper.get('h2')

    expect(heading.text()).toBe(text)
    expect(wrapper.get('section').attributes('aria-labelledby')).toBe(heading.attributes('id'))
  })

  it('lists one button per album, with title and artist, in the given order', () => {
    const wrapper = mountRow()
    const items = wrapper.get(LIST).findAll('li')

    expect(items.map((item) => item.findAll('button').length)).toEqual([1, 1, 1])
    expect(
      wrapper
        .findAll(BUTTON)
        .map((button) =>
          ['title', 'artist'].map((part) =>
            button.get(`[data-testid="recently-added-${part}"]`).text(),
          ),
        ),
    ).toEqual([
      ['Zebra Crossing', 'Nova Vale'],
      ['Anthem', 'Kite Harbor'],
      ['No Cover', 'Mira North'],
    ])
  })

  it('emits the id of the album that was clicked', async () => {
    const wrapper = mountRow()

    await wrapper.findAll(BUTTON)[1]?.trigger('click')

    expect(wrapper.emitted('select')).toEqual([['3']])
  })

  it.each([
    ['keyboard', true, [[{ block: 'nearest', inline: 'nearest' }]]],
    ['pointer', false, []],
  ])('handles a tile focused by %s', async (_, isFocusVisible, expectedCalls) => {
    const button = mountRow().findAll<HTMLButtonElement>(BUTTON)[1]
    const scrollIntoView = vi.fn()
    Object.assign(button?.element ?? {}, { scrollIntoView, matches: () => isFocusVisible })

    await button?.trigger('focus')

    expect(scrollIntoView.mock.calls).toEqual(expectedCalls)
  })

  it('loads covers lazily and shows the fallback for an album without one', () => {
    const wrapper = mountRow()
    const covers = wrapper.findAll(COVER)

    expect(
      covers.map((cover) => [
        cover.attributes('src'),
        cover.attributes('loading'),
        cover.attributes('alt'),
      ]),
    ).toEqual([
      ['/covers/7.jpg', 'lazy', ''],
      ['/covers/3.jpg', 'lazy', ''],
    ])
    expect(wrapper.findAll(BUTTON)[2]?.find(FALLBACK).exists()).toBe(true)
  })

  it('replaces only the cover that failed, and tries a new address again', async () => {
    const wrapper = mountRow()

    await wrapper.findAll(COVER)[0]?.trigger('error')
    expect(wrapper.findAll(BUTTON)[0]?.find(FALLBACK).exists()).toBe(true)
    expect(wrapper.findAll(COVER).map((cover) => cover.attributes('src'))).toEqual([
      '/covers/3.jpg',
    ])

    await wrapper.setProps({
      albums: ALBUMS.map((entry) =>
        entry.id === '7' ? { ...entry, coverArtUrl: '/covers/7-new.jpg' } : entry,
      ),
    })
    expect(wrapper.findAll(COVER)[0]?.attributes('src')).toBe('/covers/7-new.jpg')
  })

  it('shows hidden placeholders under the heading while loading', async () => {
    const wrapper = mountRow(true)

    expect(wrapper.get('h2').text()).toBe('Recently added')
    expect(wrapper.get(PLACEHOLDERS).attributes('aria-hidden')).toBe('true')
    expect(wrapper.findAll('[data-testid="recently-added-placeholder"]')).toHaveLength(5)
    expect(wrapper.find(LIST).exists()).toBe(false)

    await wrapper.setProps({ albums: ALBUMS, isLoading: false })
    expect(wrapper.find(PLACEHOLDERS).exists()).toBe(false)
    expect(wrapper.findAll(BUTTON)).toHaveLength(3)
  })

  it('gives every placeholder bar the reduced-motion class', () => {
    const bars = mountRow(true)
      .get(PLACEHOLDERS)
      .findAll('span')
      .filter((span) => span.element.childElementCount === 0)

    expect(bars).toHaveLength(15)
    expect(bars.filter((bar) => !bar.classes().includes('motion-reduce:animate-none'))).toEqual([])
  })
})
