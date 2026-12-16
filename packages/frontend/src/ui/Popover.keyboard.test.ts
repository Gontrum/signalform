import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, ref, useTemplateRef } from 'vue'
import Popover from './Popover.vue'

enableAutoUnmount(afterEach)

const item = (id: string, disabled = false): string =>
  `<button role="menuitem" data-testid="${id}"${disabled ? ' disabled' : ''}>${id}</button>`

const ITEMS = [
  item('first', true),
  item('second'),
  item('third', true),
  item('fourth'),
  item('fifth'),
].join('')

type HarnessOptions = {
  readonly items?: string
  readonly initiallyOpen?: boolean
  readonly passTrigger?: boolean
}

const mountHarness = async ({
  items = ITEMS,
  initiallyOpen = false,
  passTrigger = false,
}: HarnessOptions = {}): Promise<VueWrapper> => {
  const Harness = defineComponent({
    components: { Popover },
    setup: () => ({
      open: ref(initiallyOpen),
      passTrigger,
      trigger: useTemplateRef<HTMLElement>('trigger'),
    }),
    template: `
      <button data-testid="other">Other</button>
      <button ref="trigger" data-testid="trigger" @click="open = true">Open</button>
      <Popover v-model:open="open" :return-focus-to="passTrigger ? trigger : undefined">${items}</Popover>
    `,
  })
  const wrapper = mount(Harness, { attachTo: document.body })
  await flushPromises()
  return wrapper
}

const focusOn = (wrapper: VueWrapper, testid: string): void =>
  wrapper.get<HTMLElement>(`[data-testid="${testid}"]`).element.focus()

const openFrom = async (wrapper: VueWrapper, focusedTestid?: string): Promise<void> => {
  if (focusedTestid !== undefined) {
    focusOn(wrapper, focusedTestid)
  }
  await wrapper.get('[data-testid="trigger"]').trigger('click')
  await flushPromises()
}

const focusedId = (): string | null | undefined =>
  document.activeElement?.getAttribute('data-testid')

const press = async (key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  document.activeElement?.dispatchEvent(event)
  await flushPromises()
  return event
}

const isOpen = (wrapper: VueWrapper): boolean => wrapper.find('[role="menu"]').exists()

describe('Popover — keyboard', () => {
  beforeEach(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })

  it('focuses the first enabled item when it opens', async () => {
    const wrapper = await mountHarness()

    await openFrom(wrapper, 'trigger')

    expect(focusedId()).toBe('second')
  })

  it('focuses the first enabled item when it is mounted open', async () => {
    await mountHarness({ initiallyOpen: true })

    expect(focusedId()).toBe('second')
  })

  it('leaves the focus alone when it is mounted closed', async () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)

    mount(Popover, {
      attachTo: document.body,
      props: { open: false, returnFocusTo: trigger },
    })
    await flushPromises()

    expect(document.activeElement).toBe(document.body)
    trigger.remove()
  })

  it.each([
    { key: 'ArrowDown', from: 'second', to: 'fourth' },
    { key: 'ArrowDown', from: 'fourth', to: 'fifth' },
    { key: 'ArrowDown', from: 'fifth', to: 'second' },
    { key: 'ArrowUp', from: 'fifth', to: 'fourth' },
    { key: 'ArrowUp', from: 'fourth', to: 'second' },
    { key: 'ArrowUp', from: 'second', to: 'fifth' },
    { key: 'Home', from: 'fifth', to: 'second' },
    { key: 'End', from: 'second', to: 'fifth' },
  ])('$key moves from $from to $to without scrolling the page', async ({ key, from, to }) => {
    const wrapper = await mountHarness()
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, from)

    const event = await press(key)

    expect(focusedId()).toBe(to)
    expect(event.defaultPrevented).toBe(true)
    expect(isOpen(wrapper)).toBe(true)
  })

  it.each(['Enter', ' ', 'ArrowLeft', 'a'])('leaves the key "%s" to the browser', async (key) => {
    const wrapper = await mountHarness()
    await openFrom(wrapper, 'trigger')

    const event = await press(key)

    expect(event.defaultPrevented).toBe(false)
    expect(focusedId()).toBe('second')
    expect(isOpen(wrapper)).toBe(true)
  })

  it.each([
    { name: 'Tab', shiftKey: false },
    { name: 'Shift+Tab', shiftKey: true },
  ])('$name closes and hands the focus to the trigger', async ({ shiftKey }) => {
    const wrapper = await mountHarness()
    await openFrom(wrapper, 'trigger')

    const event = await press('Tab', { shiftKey })

    expect(wrapper.getComponent(Popover).emitted('update:open')).toEqual([[false]])
    expect(event.defaultPrevented).toBe(false)
    expect(isOpen(wrapper)).toBe(false)
    expect(focusedId()).toBe('trigger')
  })

  it('has the trigger focused before the Tab keydown is over', async () => {
    const wrapper = await mountHarness()
    await openFrom(wrapper, 'trigger')

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    )

    expect(focusedId()).toBe('trigger')
  })

  it('closes on Escape and returns the focus to the trigger', async () => {
    const wrapper = await mountHarness()
    await openFrom(wrapper, 'trigger')

    await press('Escape')

    expect(isOpen(wrapper)).toBe(false)
    expect(focusedId()).toBe('trigger')
  })

  it('returns the focus to the trigger after a backdrop click', async () => {
    const wrapper = await mountHarness()
    await openFrom(wrapper, 'trigger')
    expect(focusedId()).toBe('second')

    await wrapper.get('[aria-hidden="true"][tabindex="-1"]').trigger('click')
    await flushPromises()

    expect(isOpen(wrapper)).toBe(false)
    expect(focusedId()).toBe('trigger')
  })

  it.each([
    { name: 'another control', focusedAtOpen: 'other' },
    { name: '<body>', focusedAtOpen: undefined },
  ])('prefers returnFocusTo when $name had the focus at open time', async ({ focusedAtOpen }) => {
    const wrapper = await mountHarness({ passTrigger: true })
    await openFrom(wrapper, focusedAtOpen)
    expect(focusedId()).toBe('second')

    await press('Escape')

    expect(isOpen(wrapper)).toBe(false)
    expect(focusedId()).toBe('trigger')
  })

  it('focuses the panel without any enabled item, so Escape still works', async () => {
    const wrapper = await mountHarness({ items: item('only', true) })
    await openFrom(wrapper, 'trigger')
    const panel = wrapper.get('[role="menu"]')
    expect(document.activeElement).toBe(panel.element)
    expect(panel.classes()).toContain('focus:outline-none')

    await press('Escape')

    expect(isOpen(wrapper)).toBe(false)
    expect(focusedId()).toBe('trigger')
  })
})
