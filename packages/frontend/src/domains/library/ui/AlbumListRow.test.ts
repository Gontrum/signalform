import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import AlbumListRow from './AlbumListRow.vue'
import { chooseFromQueueMenu, setupTestEnv } from '@/test-utils'

const makeAlbum = (): {
  readonly id: string
  readonly title: string
  readonly artist: string
  readonly releaseYear: number
  readonly genre: null
  readonly coverArtUrl: string
} => ({
  id: '42',
  title: 'Dark Side of the Moon',
  artist: 'Pink Floyd',
  releaseYear: 1973,
  genre: null,
  coverArtUrl: 'http://localhost:9000/music/1/cover.jpg',
})

const makeAlbumNoYear = (): {
  readonly id: string
  readonly title: string
  readonly artist: string
  readonly releaseYear: null
  readonly genre: null
  readonly coverArtUrl: string
} => ({
  id: '43',
  title: 'Unknown Album',
  artist: 'Unknown Artist',
  releaseYear: null,
  genre: null,
  coverArtUrl: 'http://localhost:9000/music/2/cover.jpg',
})

describe('AlbumListRow', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it('renders album title, artist, and year', () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    expect(wrapper.find('[data-testid="list-row-title"]').text()).toBe('Dark Side of the Moon')
    expect(wrapper.find('[data-testid="list-row-artist"]').text()).toBe('Pink Floyd')
    expect(wrapper.find('[data-testid="list-row-year"]').text()).toBe('1973')
  })

  it('shows em-dash when releaseYear is null', () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbumNoYear() } })

    expect(wrapper.find('[data-testid="list-row-year"]').text()).toBe('—')
  })

  it('renders thumbnail image', () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    expect(wrapper.find('[data-testid="list-row-thumbnail"]').exists()).toBe(true)
  })

  it('shows music note fallback on image error', async () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    const img = wrapper.find('[data-testid="list-row-thumbnail"]')
    expect(img.exists()).toBe(true)
    await img.trigger('error')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="list-row-thumbnail"]').exists()).toBe(false)
  })

  it('emits click:navigate with albumId when row is clicked', async () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    await wrapper.find('[data-testid="album-list-row"]').trigger('click')

    expect(wrapper.emitted('click:navigate')).toBeTruthy()
    expect(wrapper.emitted('click:navigate')?.[0]).toEqual(['42'])
  })

  // A11y: keyboard equivalent for the clickable row (Enter/Space act like a click)
  it('emits click:navigate with albumId when Enter is pressed on the row', async () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    await wrapper.find('[data-testid="album-list-row"]').trigger('keydown.enter')

    expect(wrapper.emitted('click:navigate')).toBeTruthy()
    expect(wrapper.emitted('click:navigate')?.[0]).toEqual(['42'])
  })

  it('emits click:navigate with albumId when Space is pressed on the row', async () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    await wrapper.find('[data-testid="album-list-row"]').trigger('keydown.space')

    expect(wrapper.emitted('click:navigate')).toBeTruthy()
    expect(wrapper.emitted('click:navigate')?.[0]).toEqual(['42'])
  })

  it('emits click:play with albumId when play button is clicked', async () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    await wrapper.find('[data-testid="list-row-play-button"]').trigger('click')

    expect(wrapper.emitted('click:play')).toBeTruthy()
    expect(wrapper.emitted('click:play')?.[0]).toEqual(['42'])
  })

  it('does NOT emit click:navigate when play button is clicked (propagation stopped)', async () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    await wrapper.find('[data-testid="list-row-play-button"]').trigger('click')

    expect(wrapper.emitted('click:navigate')).toBeFalsy()
  })

  it('play button has type="button"', () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    const btn = wrapper.find('[data-testid="list-row-play-button"]')
    expect(btn.attributes('type')).toBe('button')
  })

  it('play button has aria-label with album title', () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    const btn = wrapper.find('[data-testid="list-row-play-button"]')
    expect(btn.attributes('aria-label')).toBe('Play album Dark Side of the Moon')
  })

  // Decorative: title and artist are visible text in the same row, and the row
  // itself carries a translated accessible name. An alternative text here would
  // be read out twice — and would be an untranslated English string.
  it('leaves the thumbnail out of the accessible name', () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    const img = wrapper.find('[data-testid="list-row-thumbnail"]')
    expect(img.attributes('alt')).toBe('')
  })

  it('renders the queue menu', () => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    expect(wrapper.find('[data-testid="list-row-menu"]').exists()).toBe(true)
  })

  it.each([
    { item: 'play-next', event: 'click:play-next', other: 'click:add-to-queue' },
    { item: 'add-to-end', event: 'click:add-to-queue', other: 'click:play-next' },
  ] as const)('emits only $event with albumId for $item', async ({ item, event, other }) => {
    const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

    await chooseFromQueueMenu(wrapper.get('[data-testid="list-row-menu"]'), item)

    expect(wrapper.emitted(event)).toEqual([['42']])
    expect(wrapper.emitted(other)).toBeUndefined()
    expect(wrapper.emitted('click:navigate')).toBeUndefined()
    expect(wrapper.emitted('click:play')).toBeUndefined()
  })

  it.each(['Enter', ' '])(
    'does not navigate when "%s" is pressed on the menu trigger',
    async (key) => {
      const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

      await wrapper.get('[data-testid="list-row-menu"]').trigger('keydown', { key })

      expect(wrapper.emitted('click:navigate')).toBeUndefined()
    },
  )

  it.each(['list-row-play-button', 'list-row-menu'])(
    '%s is 44px and hidden only on hover-capable devices',
    (testId) => {
      const wrapper = mount(AlbumListRow, { props: { album: makeAlbum() } })

      const classes = wrapper.find(`[data-testid="${testId}"]`).classes()

      expect(classes).not.toContain('opacity-0')
      expect(classes).toEqual(
        expect.arrayContaining([
          'min-h-11',
          'min-w-11',
          '[@media(hover:hover)]:opacity-0',
          '[@media(hover:hover)]:focus:opacity-100',
          '[@media(hover:hover)]:group-hover:opacity-100',
        ]),
      )
    },
  )
})
