import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import AlbumActionButtons from './AlbumActionButtons.vue'
import { chooseFromQueueMenu, setupTestEnv } from '@/test-utils'
import {
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from '@/platform/ui/buttons'

const tokens = (classes: string): readonly string[] => classes.split(' ')

describe('AlbumActionButtons', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  const mountButtons = (
    props: Partial<InstanceType<typeof AlbumActionButtons>['$props']> = {},
  ): ReturnType<typeof mount> =>
    mount(AlbumActionButtons, {
      props: {
        albumId: '42',
        albumTitle: 'Dark Side of the Moon',
        albumArtist: 'Pink Floyd',
        playState: 'idle',
        queueState: 'idle',
        ...props,
      },
    })

  describe('default (compact) size (SearchResultsList rows)', () => {
    it('renders the play button label hidden below sm (hidden sm:inline)', () => {
      const wrapper = mountButtons()

      const label = wrapper.find('[data-testid="play-album-text"]')
      expect(label.classes()).toContain('hidden')
      expect(label.classes()).toContain('sm:inline')
    })

    it('does not render an menu caption', () => {
      const wrapper = mountButtons()

      expect(wrapper.find('[data-testid="album-menu-text"]').exists()).toBe(false)
    })

    it('styles play as a secondary button, because every result row has one', () => {
      const wrapper = mountButtons()

      const classes = wrapper.get('[data-testid="play-album-button-42"]').classes()
      expect(classes).toEqual(tokens(BUTTON_SECONDARY_CLASS))
      expect(classes).not.toContain('bg-accent-fill')
    })

    it('styles queue as an icon button', () => {
      const wrapper = mountButtons()

      expect(wrapper.get('[data-testid="album-menu-42"]').classes()).toEqual(
        tokens(ICON_BUTTON_CLASS),
      )
    })

    it('keeps the wrapper margin from sm up only', () => {
      const wrapper = mountButtons()

      expect(wrapper.classes()).toContain('sm:ml-4')
      expect(wrapper.classes()).not.toContain('ml-4')
    })

    it.each([
      ['success', 'text-success'],
      ['error', 'text-error'],
    ] as const)('shows the play %s icon in a colour visible on white', (playState, colour) => {
      const wrapper = mountButtons({ playState })

      expect(wrapper.get('[data-testid="play-album-button-42"] svg').classes()).toEqual([
        'h-5',
        'w-5',
        colour,
      ])
    })
  })

  describe('size="large" variant (AlbumDetailView hero CTA)', () => {
    it('always shows the play button label (no hidden/sm:inline classes)', () => {
      const wrapper = mountButtons({ size: 'large' })

      const label = wrapper.find('[data-testid="play-album-text"]')
      expect(label.classes()).not.toContain('hidden')
      expect(label.classes()).not.toContain('sm:inline')
      expect(label.text()).toBe('Play album')
    })

    it('always shows the menu caption', () => {
      const wrapper = mountButtons({ size: 'large' })

      const label = wrapper.find('[data-testid="album-menu-text"]')
      expect(label.exists()).toBe(true)
      expect(label.text()).toBe('Queue')
    })

    it('styles play as the filled primary button', () => {
      const wrapper = mountButtons({ size: 'large' })

      const classes = wrapper.get('[data-testid="play-album-button"]').classes()
      expect(classes).toEqual([...tokens(BUTTON_PRIMARY_CLASS), 'mt-2'])
      expect(classes).toContain('bg-accent-fill')
    })

    it('styles queue as a secondary button', () => {
      const wrapper = mountButtons({ size: 'large' })

      expect(wrapper.get('[data-testid="album-menu"]').classes()).toEqual([
        ...tokens(BUTTON_SECONDARY_CLASS),
        'mt-2',
      ])
    })

    it('drops the wrapper margin (not needed outside a dense results row)', () => {
      const wrapper = mountButtons({ size: 'large' })

      expect(wrapper.classes()).toEqual(['flex', 'gap-2'])
    })

    it.each([
      ['success', 'text-white'],
      ['error', 'text-error/30'],
    ] as const)('keeps the play %s icon colour of the filled button', (playState, colour) => {
      const wrapper = mountButtons({ size: 'large', playState })

      expect(wrapper.get('[data-testid="play-album-button"] svg').classes()).toEqual([
        'h-5',
        'w-5',
        colour,
      ])
    })

    // Regression guard: AlbumDetailView renders exactly one album per page, so its
    // hero Play/Queue/Go-to-artist buttons use stable, bare test-ids instead of the
    // albumId-suffixed ones the compact (list) variant needs to disambiguate rows.
    // e2e journeys (album-play.spec.ts, library-play.spec.ts) navigate to
    // AlbumDetailView and assert on these bare ids directly.
    it('uses bare (non-parametrized) test-ids, unlike the albumId-suffixed compact variant', () => {
      const wrapper = mountButtons({ size: 'large' })

      expect(wrapper.find('[data-testid="play-album-button"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="album-menu"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="play-album-button-42"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="album-menu-42"]').exists()).toBe(false)
    })

    it('uses a bare go-to-artist test-id when shown', () => {
      const wrapper = mountButtons({ size: 'large', showGoToArtist: true })

      expect(wrapper.find('[data-testid="go-to-artist-button"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="go-to-artist-button-42"]').exists()).toBe(false)
    })
  })

  describe('shared behaviour, size="large"', () => {
    it('emits play on play button click', async () => {
      const wrapper = mountButtons({ size: 'large' })

      await wrapper.find('[data-testid="play-album-button"]').trigger('click')

      expect(wrapper.emitted('play')).toHaveLength(1)
    })

    it.each([
      { item: 'play-next', event: 'play-next', other: 'add-to-queue' },
      { item: 'add-to-end', event: 'add-to-queue', other: 'play-next' },
    ] as const)('emits only $event when $item is chosen', async ({ item, event, other }) => {
      const wrapper = mountButtons({ size: 'large' })

      await chooseFromQueueMenu(wrapper.find('[data-testid="album-menu"]'), item)

      expect(wrapper.emitted(event)).toEqual([[]])
      expect(wrapper.emitted(other)).toBeUndefined()
      expect(wrapper.emitted('play')).toBeUndefined()
    })

    it('shows the error icon on the queue button when queueState is error', () => {
      const wrapper = mountButtons({ size: 'large', queueState: 'error' })

      expect(wrapper.find('[data-testid="queue-menu-error"]').exists()).toBe(true)
    })
  })

  describe('shared behaviour, default (compact) size', () => {
    it('emits play on play button click', async () => {
      const wrapper = mountButtons()

      await wrapper.find('[data-testid="play-album-button-42"]').trigger('click')

      expect(wrapper.emitted('play')).toHaveLength(1)
    })

    it.each([
      { item: 'play-next', event: 'play-next', other: 'add-to-queue' },
      { item: 'add-to-end', event: 'add-to-queue', other: 'play-next' },
    ] as const)('emits only $event when $item is chosen', async ({ item, event, other }) => {
      const wrapper = mountButtons()

      await chooseFromQueueMenu(wrapper.find('[data-testid="album-menu-42"]'), item)

      expect(wrapper.emitted(event)).toEqual([[]])
      expect(wrapper.emitted(other)).toBeUndefined()
      expect(wrapper.emitted('play')).toBeUndefined()
    })

    it('uses an albumId-suffixed go-to-artist test-id when shown', () => {
      const wrapper = mountButtons({ showGoToArtist: true })

      expect(wrapper.find('[data-testid="go-to-artist-button-42"]').exists()).toBe(true)
    })
  })

  describe.each([
    ['compact', 'go-to-artist-button-42'],
    ['large', 'go-to-artist-button'],
  ] as const)('go-to-artist button, size="%s"', (size, testId) => {
    it('is hidden below sm through its wrapper, not through its own display classes', () => {
      const wrapper = mountButtons({ size, showGoToArtist: true })

      const button = wrapper.get(`[data-testid="${testId}"]`)
      expect(button.classes()).toEqual(tokens(BUTTON_SECONDARY_CLASS))
      expect([...(button.element.parentElement?.classList ?? [])]).toEqual([
        'hidden',
        'sm:contents',
      ])
    })

    it('emits go-to-artist on click', async () => {
      const wrapper = mountButtons({ size, showGoToArtist: true })

      await wrapper.get(`[data-testid="${testId}"]`).trigger('click')

      expect(wrapper.emitted('go-to-artist')).toHaveLength(1)
    })

    it('leaves no empty wrapper behind when it is not shown', () => {
      const wrapper = mountButtons({ size })

      expect(wrapper.element.children).toHaveLength(2)
    })
  })
})
