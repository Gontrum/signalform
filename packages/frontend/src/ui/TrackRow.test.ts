import { beforeEach, describe, expect, it } from 'vitest'
import { mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { AudioQuality } from '@signalform/shared'
import TrackRow from './TrackRow.vue'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import { chooseFromQueueMenu, setupTestEnv } from '@/test-utils'

type Props = InstanceType<typeof TrackRow>['$props']
type Wrapper = VueWrapper<InstanceType<typeof TrackRow>>

const losslessFlac: AudioQuality = {
  format: 'FLAC',
  bitDepth: 24,
  bitrate: 1411000,
  sampleRate: 96000,
  lossless: true,
}

const byTestid = (wrapper: Wrapper, testid: string): DOMWrapper<Element> =>
  wrapper.find(`[data-testid="${testid}"]`)

const rowButton = (wrapper: Wrapper): DOMWrapper<Element> => byTestid(wrapper, 'track-row-play')

const menuButton = (wrapper: Wrapper): DOMWrapper<Element> => byTestid(wrapper, 'track-row-menu')

const spokenParts = (wrapper: Wrapper): readonly string[] =>
  [
    'track-row-action',
    'track-row-number',
    'track-row-title',
    'track-row-subline',
    'quality-badge',
    'track-row-note',
    'track-row-duration',
  ]
    .map((testid) => rowButton(wrapper).find(`[data-testid="${testid}"]`))
    .filter((part) => part.exists())
    .map((part) => part.attributes('aria-label') ?? part.text())

describe('TrackRow', () => {
  let i18nStore: ReturnType<typeof setupTestEnv>

  beforeEach(() => {
    i18nStore = setupTestEnv()
  })

  const mountRow = (props: Partial<Props> = {}): Wrapper =>
    mount(TrackRow, { props: { title: 'Breathe', artist: 'Pink Floyd', ...props } })

  describe('events', () => {
    it('emits only play when the row is clicked', async () => {
      const wrapper = mountRow()

      await rowButton(wrapper).trigger('click')

      expect(wrapper.emitted('play')).toEqual([[]])
      expect(wrapper.emitted('pause')).toBeUndefined()
      expect(wrapper.emitted('add-to-queue')).toBeUndefined()
    })

    it.each([
      { item: 'play-next', event: 'play-next' },
      { item: 'add-to-end', event: 'add-to-queue' },
      { item: 'play-only', event: 'play-only' },
    ] as const)('emits only $event when $item is chosen', async ({ item, event }) => {
      const wrapper = mountRow({ offersPlayOnly: true })

      await chooseFromQueueMenu(menuButton(wrapper), item)

      const events = ['play', 'pause', 'play-next', 'add-to-queue', 'play-only']
      expect(events.filter((name) => wrapper.emitted(name))).toEqual([event])
      expect(wrapper.emitted(event)).toEqual([[]])
    })

    it('offers "Play only this track" only on request', async () => {
      const wrapper = mountRow()

      await menuButton(wrapper).trigger('click')

      expect(document.querySelectorAll('[role="menuitem"]')).toHaveLength(2)
      wrapper.unmount()
    })

    it('emits only pause when the playing row is clicked', async () => {
      const wrapper = mountRow({ currentState: 'playing' })

      await rowButton(wrapper).trigger('click')

      expect(wrapper.emitted('pause')).toEqual([[]])
      expect(wrapper.emitted('play')).toBeUndefined()
    })

    it('emits only play when the current but paused row is clicked', async () => {
      const wrapper = mountRow({ currentState: 'paused' })

      await rowButton(wrapper).trigger('click')

      expect(wrapper.emitted('play')).toEqual([[]])
      expect(wrapper.emitted('pause')).toBeUndefined()
    })

    it('disables both buttons and emits nothing when disabled', async () => {
      const wrapper = mountRow({ disabled: true })

      await rowButton(wrapper).trigger('click')
      await menuButton(wrapper).trigger('click')

      expect(rowButton(wrapper).attributes('disabled')).toBeDefined()
      expect(menuButton(wrapper).attributes('disabled')).toBeDefined()
      expect(wrapper.emitted()).not.toHaveProperty('play')
      expect(document.querySelector('[role="menu"]')).toBeNull()
    })

    it('enables both buttons by default', () => {
      const wrapper = mountRow()

      expect(rowButton(wrapper).attributes('disabled')).toBeUndefined()
      expect(menuButton(wrapper).attributes('disabled')).toBeUndefined()
    })
  })

  // jsdom does not turn a key press into a click, so this covers the
  // preconditions: native buttons and no handler that swallows or doubles it.
  describe('keyboard', () => {
    it.each(['track-row-play', 'track-row-menu'])(
      '%s is a focusable native button that leaves Enter and Space to the browser',
      (testid) => {
        const wrapper = mountRow()
        const element = wrapper.find<HTMLButtonElement>(`[data-testid="${testid}"]`).element

        const keys = ['Enter', ' '].flatMap((key) =>
          ['keydown', 'keyup'].map((type) => {
            const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true })
            element.dispatchEvent(event)
            return event.defaultPrevented
          }),
        )

        expect(element.tagName).toBe('BUTTON')
        expect(element.type).toBe('button')
        expect(element.tabIndex).toBe(0)
        expect(keys).toEqual([false, false, false, false])
        expect(wrapper.emitted('play')).toBeUndefined()
        expect(wrapper.emitted('add-to-queue')).toBeUndefined()
      },
    )
  })

  describe('structure', () => {
    it('renders exactly two sibling buttons, none inside another', () => {
      const wrapper = mountRow({
        coverArtUrl: '/cover.jpg',
        album: 'The Dark Side of the Moon',
        source: 'local',
        quality: losslessFlac,
        note: 'Also available on: Tidal',
        durationSeconds: 163,
      })

      expect(wrapper.findAll('button')).toHaveLength(2)
      expect(wrapper.findAll('button button, button a, button [tabindex]')).toHaveLength(0)
      expect(rowButton(wrapper).element.parentElement).toBe(wrapper.element)
      expect(menuButton(wrapper).element.parentElement).toBe(wrapper.element)
    })

    it('gives the row its touch height, pressed feedback and an inset focus ring', () => {
      const classes = rowButton(mountRow()).classes()

      expect(classes).toEqual(
        expect.arrayContaining([
          'min-h-14',
          'min-w-0',
          'flex-1',
          'active:opacity-50',
          '-outline-offset-2',
        ]),
      )
    })

    it('builds the menu button from ICON_BUTTON_CLASS with an inset focus ring', () => {
      const classes = menuButton(mountRow()).classes()

      expect(classes).toEqual(
        expect.arrayContaining([...ICON_BUTTON_CLASS.split(' '), 'shrink-0', '-outline-offset-2']),
      )
    })

    it('keeps title and subline on one line each', () => {
      const wrapper = mountRow()

      expect(byTestid(wrapper, 'track-row-title').classes()).toContain('truncate')
      expect(byTestid(wrapper, 'track-row-subline').classes()).toContain('truncate')
    })
  })

  describe('leading element', () => {
    it('shows the decorative cover and no number when both are given', () => {
      const wrapper = mountRow({ coverArtUrl: '/cover.jpg', trackNumber: 7 })
      const image = byTestid(wrapper, 'track-row-cover').find('img')

      expect(image.attributes('src')).toBe('/cover.jpg')
      expect(image.attributes('alt')).toBe('')
      expect(byTestid(wrapper, 'track-row-number').exists()).toBe(false)
    })

    it('keeps the empty cover box when the image fails, and retries a new url', async () => {
      const wrapper = mountRow({ coverArtUrl: '/broken.jpg' })

      await wrapper.find('img').trigger('error')
      expect(wrapper.find('img').exists()).toBe(false)
      expect(byTestid(wrapper, 'track-row-cover').exists()).toBe(true)

      await wrapper.setProps({ coverArtUrl: '/other.jpg' })
      expect(wrapper.find('img').attributes('src')).toBe('/other.jpg')
    })

    it('shows the track number without a cover', () => {
      const wrapper = mountRow({ trackNumber: 7 })

      expect(byTestid(wrapper, 'track-row-number').text()).toBe('7')
      expect(wrapper.find('img').exists()).toBe(false)
    })

    it('renders neither when neither is given', () => {
      const wrapper = mountRow()

      expect(byTestid(wrapper, 'track-row-cover').exists()).toBe(false)
      expect(byTestid(wrapper, 'track-row-number').exists()).toBe(false)
    })
  })

  describe('optional content', () => {
    it('renders title, subline, badge, note and duration', () => {
      const wrapper = mountRow({
        album: 'The Dark Side of the Moon',
        source: 'local',
        quality: losslessFlac,
        note: 'Also available on: Tidal',
        durationSeconds: 163,
      })

      expect(byTestid(wrapper, 'track-row-title').text()).toBe('Breathe')
      expect(byTestid(wrapper, 'track-row-subline').text()).toBe(
        'Pink Floyd · The Dark Side of the Moon',
      )
      expect(byTestid(wrapper, 'quality-badge').text()).toBe('FLAC 24/96')
      expect(byTestid(wrapper, 'track-row-note').text()).toBe('Also available on: Tidal')
      expect(byTestid(wrapper, 'track-row-duration').text()).toBe('2:43')
    })

    it.each([
      [{ artist: 'Pink Floyd', album: undefined }, 'Pink Floyd'],
      [{ artist: undefined, album: 'Meddle' }, 'Meddle'],
    ])('shows no separator for %o', (props, expected) => {
      expect(byTestid(mountRow(props), 'track-row-subline').text()).toBe(expected)
    })

    it('renders no element for anything missing', () => {
      const wrapper = mountRow({ artist: undefined })

      expect(byTestid(wrapper, 'track-row-details').exists()).toBe(false)
      expect(byTestid(wrapper, 'track-row-subline').exists()).toBe(false)
      expect(byTestid(wrapper, 'quality-badge').exists()).toBe(false)
      expect(byTestid(wrapper, 'track-row-note').exists()).toBe(false)
      expect(byTestid(wrapper, 'track-row-duration').exists()).toBe(false)
    })

    it('renders no duration for the 0 that LMS reports for an unknown length', () => {
      expect(byTestid(mountRow({ durationSeconds: 0 }), 'track-row-duration').exists()).toBe(false)
    })

    it('renders a source badge without quality data', () => {
      expect(byTestid(mountRow({ source: 'tidal' }), 'quality-badge').text()).toBe('Tidal')
    })

    it('renders a quality badge for an unknown source', () => {
      expect(byTestid(mountRow({ quality: losslessFlac }), 'quality-badge').text()).toBe(
        'FLAC 24/96',
      )
    })
  })

  describe('current track', () => {
    it.each(['playing', 'paused'] as const)('marks the %s row', (currentState) => {
      const wrapper = mountRow({ currentState })

      expect(rowButton(wrapper).attributes('aria-current')).toBe('true')
      expect(wrapper.classes()).toEqual(
        expect.arrayContaining(['border-accent-marker', 'bg-accent-tint']),
      )
      expect(byTestid(wrapper, 'track-row-title').classes()).toContain('text-accent-strong')
    })

    it('leaves every other row unmarked', () => {
      const wrapper = mountRow()

      expect(rowButton(wrapper).attributes('aria-current')).toBeUndefined()
      expect(wrapper.classes()).toContain('border-transparent')
      expect(wrapper.classes()).not.toContain('bg-accent-tint')
    })
  })

  describe('queue state', () => {
    it.each([
      [undefined, 'queue-menu-dots'],
      ['idle', 'queue-menu-dots'],
      ['success', 'queue-menu-success'],
      ['error', 'queue-menu-error'],
    ] as const)('shows exactly one icon for %s', (queueState, testid) => {
      const icons = menuButton(mountRow({ queueState })).findAll('svg')

      expect(icons.map((icon) => icon.attributes('data-testid'))).toEqual([testid])
    })
  })

  describe('accessible names', () => {
    it.each([
      ['en', undefined, 'Play'],
      ['en', 'paused', 'Play'],
      ['en', 'playing', 'Pause'],
      ['de', undefined, 'Abspielen'],
      ['de', 'paused', 'Abspielen'],
      ['de', 'playing', 'Pause'],
    ] as const)('starts the row name with the action in %s while %s', (language, state, action) => {
      i18nStore.setLanguage(language)
      const row = rowButton(mountRow({ currentState: state }))

      expect(row.element.firstElementChild?.textContent).toBe(action)
      expect(row.element.firstElementChild?.classList.contains('sr-only')).toBe(true)
    })

    it('names the row by its content, with nothing overriding or hiding it', () => {
      const wrapper = mountRow({
        trackNumber: 7,
        album: 'Meddle',
        quality: losslessFlac,
        note: 'Also available on: Tidal',
        durationSeconds: 163,
      })

      expect(
        ['aria-label', 'aria-labelledby', 'aria-describedby'].filter((name) =>
          rowButton(wrapper).element.hasAttribute(name),
        ),
      ).toEqual([])
      expect(spokenParts(wrapper)).toEqual([
        'Play',
        '7',
        'Breathe',
        'Pink Floyd · Meddle',
        'Quality: FLAC 24/96 (lossless)',
        'Also available on: Tidal',
        '2:43',
      ])
    })

    it.each([
      ['en', 'More options for Breathe'],
      ['de', 'Weitere Optionen für Breathe'],
    ] as const)('names the menu button in %s', (language, expected) => {
      i18nStore.setLanguage(language)

      expect(menuButton(mountRow()).attributes('aria-label')).toBe(expected)
    })

    it('follows a language switch made after mount', async () => {
      const wrapper = mountRow()

      i18nStore.setLanguage('de')
      await nextTick()

      expect(byTestid(wrapper, 'track-row-action').text()).toBe('Abspielen')
      expect(menuButton(wrapper).attributes('aria-label')).toBe('Weitere Optionen für Breathe')
    })

    it('keeps dollar signs in names intact', () => {
      const wrapper = mountRow({ title: 'Ca$$h', artist: "A$'AP" })

      expect(spokenParts(wrapper)).toEqual(['Play', 'Ca$$h', "A$'AP"])
      expect(menuButton(wrapper).attributes('aria-label')).toBe('More options for Ca$$h')
    })
  })

  describe('pending', () => {
    it.each([163, undefined])('shows a silent spinner and busy row (duration %s)', (duration) => {
      const wrapper = mountRow({ pending: true, durationSeconds: duration })

      expect(rowButton(wrapper).attributes('aria-busy')).toBe('true')
      expect(rowButton(wrapper).attributes('disabled')).toBeUndefined()
      expect(byTestid(wrapper, 'track-row-pending').attributes('role')).toBeUndefined()
      expect(byTestid(wrapper, 'track-row-pending').text()).toBe('')
      expect(rowButton(wrapper).findAll('div')).toHaveLength(0)
    })

    it('keeps the duration in place, invisible, so nothing shifts', async () => {
      const wrapper = mountRow({ pending: true, durationSeconds: 163 })

      expect(byTestid(wrapper, 'track-row-duration').text()).toBe('2:43')
      expect(byTestid(wrapper, 'track-row-duration').classes()).toContain('opacity-0')
      expect(byTestid(wrapper, 'track-row-pending').classes()).toContain('absolute')

      await wrapper.setProps({ pending: false })
      expect(byTestid(wrapper, 'track-row-duration').classes()).not.toContain('opacity-0')
      expect(byTestid(wrapper, 'track-row-pending').exists()).toBe(false)
    })

    it('is neither busy nor spinning by default', () => {
      const wrapper = mountRow()

      expect(rowButton(wrapper).attributes('aria-busy')).toBeUndefined()
      expect(byTestid(wrapper, 'track-row-pending').exists()).toBe(false)
    })
  })
})
