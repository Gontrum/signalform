import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, type FunctionalComponent } from 'vue'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import { chooseFromQueueMenu, setupTestEnv } from '@/test-utils'
import QueueMenu from './QueueMenu.vue'

type Props = InstanceType<typeof QueueMenu>['$props']

const EVENTS = ['play-next', 'add-to-queue', 'play-only'] as const

const body = (): DOMWrapper<HTMLElement> => new DOMWrapper(document.body)

const menu = (): DOMWrapper<Element> => body().find('[role="menu"]')

const items = (): readonly DOMWrapper<Element>[] => body().findAll('[role="menuitem"]')

const itemTexts = (): readonly string[] => items().map((item) => item.text())

const rectAt = (left: number, top: number): DOMRect => new DOMRect(left, top, 44, 44)

const stubViewport = (width: number, height: number): void => {
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width)
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(height)
}

describe('QueueMenu', () => {
  let i18nStore: ReturnType<typeof setupTestEnv>
  let mounted: readonly VueWrapper[] = []

  beforeEach(() => {
    i18nStore = setupTestEnv()
  })

  afterEach(() => {
    mounted.forEach((wrapper) => wrapper.unmount())
    mounted = []
    vi.restoreAllMocks()
  })

  const mountMenu = (
    props: Partial<Props> = {},
    attrs: Readonly<Record<string, string>> = {},
  ): VueWrapper<InstanceType<typeof QueueMenu>> => {
    const wrapper = mount(QueueMenu, {
      props: { title: 'Breathe', ...props },
      attrs,
      attachTo: document.body,
    })
    mounted = [...mounted, wrapper]
    return wrapper
  }

  const mountInRow = (listeners: Readonly<Record<string, () => void>>): VueWrapper => {
    const Row: FunctionalComponent = () =>
      h('div', { role: 'button', ...listeners }, h(QueueMenu, { title: 'A' }))
    const wrapper = mount(Row, { attachTo: document.body })
    mounted = [...mounted, wrapper]
    return wrapper
  }

  const openMenu = async (
    props: Partial<Props> = {},
  ): Promise<VueWrapper<InstanceType<typeof QueueMenu>>> => {
    const wrapper = mountMenu(props)
    await wrapper.get('button').trigger('click')
    return wrapper
  }

  describe('opening and closing', () => {
    it('is closed at first, opens on click and reports its state', async () => {
      const wrapper = mountMenu()
      const trigger = wrapper.get('button')
      expect(menu().exists()).toBe(false)
      expect(trigger.attributes('aria-haspopup')).toBe('menu')
      expect(trigger.attributes('aria-expanded')).toBe('false')

      await trigger.trigger('click')

      expect(menu().exists()).toBe(true)
      expect(trigger.attributes('aria-expanded')).toBe('true')
    })

    it('is rendered in the body, outside the parent of its trigger', async () => {
      const wrapper = await openMenu()

      const parent = wrapper.get('button').element.parentElement
      expect(parent).not.toBe(document.body)
      expect(parent?.contains(menu().element)).toBe(false)
      expect(menu().element.parentElement?.parentElement).toBe(document.body)
    })

    it('closes on a click on the backdrop', async () => {
      await openMenu()

      await body().get('button[aria-hidden="true"]').trigger('click')

      expect(menu().exists()).toBe(false)
    })

    it('closes when the window is resized', async () => {
      await openMenu()

      window.dispatchEvent(new Event('resize'))
      await nextTick()

      expect(menu().exists()).toBe(false)
    })

    it('removes the open menu together with its row', async () => {
      const wrapper = await openMenu()

      wrapper.unmount()

      expect(menu().exists()).toBe(false)
    })

    it('does not open while disabled', async () => {
      const wrapper = await openMenu({ disabled: true })

      expect(wrapper.get('button').attributes('disabled')).toBeDefined()
      expect(menu().exists()).toBe(false)
    })
  })

  describe('choosing an item', () => {
    it.each([
      { item: 'play-next', event: 'play-next' },
      { item: 'add-to-end', event: 'add-to-queue' },
      { item: 'play-only', event: 'play-only' },
    ] as const)('$item emits only $event and closes', async ({ item, event }) => {
      const wrapper = mountMenu({ offersPlayOnly: true })

      await chooseFromQueueMenu(wrapper.get('button'), item)

      expect(EVENTS.filter((name) => wrapper.emitted(name))).toEqual([event])
      expect(wrapper.emitted(event)).toEqual([[]])
      expect(menu().exists()).toBe(false)
      expect(document.activeElement).toBe(wrapper.get('button').element)
    })
  })

  describe('text', () => {
    it.each([
      {
        language: 'en',
        name: 'More options for Breathe',
        texts: ['Play next', 'Add to end of queue', 'Play only this track'],
      },
      {
        language: 'de',
        name: 'Weitere Optionen für Breathe',
        texts: ['Als Nächstes spielen', 'Ans Ende der Warteschlange', 'Nur diesen Titel spielen'],
      },
    ] as const)('is complete in $language', async ({ language, name, texts }) => {
      i18nStore.setLanguage(language)
      const wrapper = await openMenu({ offersPlayOnly: true })

      expect(itemTexts()).toEqual(texts)
      expect(wrapper.get('button').attributes('aria-label')).toBe(name)
      expect(menu().attributes('aria-label')).toBe(name)
    })

    it('leaves out "Play only this track" unless asked for', async () => {
      await openMenu()

      expect(itemTexts()).toEqual(['Play next', 'Add to end of queue'])
    })

    it('follows a language switch while open', async () => {
      await openMenu()

      i18nStore.setLanguage('de')
      await nextTick()

      expect(itemTexts()).toEqual(['Als Nächstes spielen', 'Ans Ende der Warteschlange'])
    })

    it('keeps dollar signs in the title intact', () => {
      expect(mountMenu({ title: 'Ca$$h' }).get('button').attributes('aria-label')).toBe(
        'More options for Ca$$h',
      )
    })

    it('takes a given label and caption instead', () => {
      const wrapper = mount(QueueMenu, {
        props: { title: 'Meddle', label: 'Add album Meddle to queue' },
        slots: { default: 'Queue' },
      })

      expect(wrapper.get('button').attributes('aria-label')).toBe('Add album Meddle to queue')
      expect(wrapper.get('button').text()).toBe('Queue')
    })
  })

  describe('keyboard', () => {
    it('focuses the first item, moves with the arrow keys and wraps', async () => {
      await openMenu({ offersPlayOnly: true })
      await nextTick()
      const focused = (): string | null | undefined => document.activeElement?.textContent?.trim()
      expect(focused()).toBe('Play next')

      await menu().trigger('keydown', { key: 'ArrowDown' })
      expect(focused()).toBe('Add to end of queue')
      await menu().trigger('keydown', { key: 'End' })
      expect(focused()).toBe('Play only this track')
      await menu().trigger('keydown', { key: 'ArrowDown' })
      expect(focused()).toBe('Play next')
    })

    it.each(['Escape', 'Tab'])('%s closes and returns the focus', async (key) => {
      const wrapper = await openMenu()
      await nextTick()
      expect(document.activeElement).not.toBe(wrapper.get('button').element)

      await menu().trigger('keydown', { key })

      expect(menu().exists()).toBe(false)
      expect(document.activeElement).toBe(wrapper.get('button').element)
      expect(EVENTS.filter((name) => wrapper.emitted(name))).toEqual([])
    })

    it.each(['Enter', ' '])('leaves "%s" to the native button and to nobody above it', (key) => {
      const onKeydown = vi.fn()
      const onClick = vi.fn()
      const wrapper = mountInRow({ onKeydown, onClick })
      const trigger = wrapper.get('button')
      const keydown = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })

      trigger.element.dispatchEvent(keydown)
      trigger.element.dispatchEvent(new MouseEvent('click', { bubbles: true }))

      expect(keydown.defaultPrevented).toBe(false)
      expect(onKeydown).not.toHaveBeenCalled()
      expect(onClick).not.toHaveBeenCalled()
    })

    it('lets choosing an item reach nobody above the trigger', async () => {
      const onClick = vi.fn()
      const wrapper = mountInRow({ onClick })

      await chooseFromQueueMenu(wrapper.get('button'), 'play-next')

      expect(onClick).not.toHaveBeenCalled()
    })
  })

  describe('appearance', () => {
    it.each([
      [undefined, 'queue-menu-dots'],
      ['idle', 'queue-menu-dots'],
      ['success', 'queue-menu-success'],
      ['error', 'queue-menu-error'],
    ] as const)('shows exactly one icon for %s', (queueState, testid) => {
      const icons = mountMenu({ queueState }).get('button').findAll('svg')

      expect(icons.map((icon) => icon.attributes('data-testid'))).toEqual([testid])
    })

    it('is an icon button by default and adds the classes of its parent', () => {
      const trigger = mountMenu({}, { class: 'shrink-0', 'data-testid': 'x' }).get('button')

      expect(trigger.classes()).toEqual(['shrink-0', ...ICON_BUTTON_CLASS.split(' ')])
      expect(trigger.attributes('data-testid')).toBe('x')
    })

    it('replaces the icon button classes by a given style', () => {
      expect(mountMenu({ triggerClass: 'h-11 w-11' }).get('button').classes()).toEqual([
        'h-11',
        'w-11',
      ])
    })
  })

  describe('position', () => {
    it.each([
      {
        name: 'below a trigger at the top',
        rect: rectAt(320, 100),
        expected: { top: '148px', bottom: '', left: '124px', maxHeight: '656px' },
      },
      {
        name: 'above a trigger at the bottom',
        rect: rectAt(320, 700),
        expected: { top: '', bottom: '116px', left: '124px', maxHeight: '688px' },
      },
    ])('opens $name', async ({ rect, expected }) => {
      stubViewport(375, 812)
      const wrapper = mountMenu()
      vi.spyOn(wrapper.get('button').element, 'getBoundingClientRect').mockReturnValue(rect)

      await wrapper.get('button').trigger('click')

      const { top, bottom, left, maxHeight, width } =
        body().get<HTMLElement>('[role="menu"]').element.style
      expect({ top, bottom, left, maxHeight }).toEqual(expected)
      expect(width).toBe('240px')
    })
  })
})
