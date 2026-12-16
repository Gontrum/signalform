import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, ref, useTemplateRef } from 'vue'
import Popover from './Popover.vue'

enableAutoUnmount(afterEach)

const CONTROLS = `
  <button data-testid="disabled-chip" disabled>Disabled</button>
  <button data-testid="chip">Chip</button>
  <button data-testid="unreachable" tabindex="-1">Unreachable</button>
  <input data-testid="genre" type="text" list="genres" />
  <datalist id="genres"><option value="Jazz" /></datalist>
  <button v-if="hasReset" data-testid="reset" @click="hasReset = false">Reset</button>
`

type HarnessOptions = {
  readonly content?: string
  readonly passTrigger?: boolean
}

const mountHarness = ({
  content = CONTROLS,
  passTrigger = false,
}: HarnessOptions = {}): VueWrapper => {
  const Harness = defineComponent({
    components: { Popover },
    setup: () => ({
      open: ref(false),
      hasReset: ref(true),
      passTrigger,
      trigger: useTemplateRef<HTMLElement>('trigger'),
    }),
    template: `
      <div data-testid="ancestor">
        <button data-testid="other">Other</button>
        <button ref="trigger" data-testid="trigger" @click="open = true">Open</button>
        <Popover
          v-model:open="open"
          variant="dialog"
          aria-label="Filters"
          data-testid="panel"
          :return-focus-to="passTrigger ? trigger : undefined"
        >${content}</Popover>
        <button data-testid="behind">Behind</button>
      </div>
    `,
  })
  return mount(Harness, { attachTo: document.body })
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

const isOpen = (wrapper: VueWrapper): boolean => wrapper.find('[data-testid="panel"]').exists()

describe('Popover — dialog variant', () => {
  beforeEach(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })

  it('stays a menu unless the variant says otherwise', () => {
    const wrapper = mount(Popover, { props: { open: true } })

    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('is a labelled dialog that does not claim to be modal', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')

    const panel = wrapper.get('[data-testid="panel"]')
    expect(panel.attributes('role')).toBe('dialog')
    expect(panel.attributes('aria-label')).toBe('Filters')
    expect(panel.attributes('aria-modal')).toBeUndefined()
  })

  it('focuses the panel itself when it opens', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')

    expect(focusedId()).toBe('panel')
  })

  it.each([
    { name: 'Tab', shiftKey: false, from: 'panel', to: 'chip' },
    { name: 'Tab', shiftKey: false, from: 'chip', to: 'genre' },
    { name: 'Tab', shiftKey: false, from: 'genre', to: 'reset' },
    { name: 'Tab', shiftKey: false, from: 'reset', to: 'chip' },
    { name: 'Shift+Tab', shiftKey: true, from: 'panel', to: 'reset' },
    { name: 'Shift+Tab', shiftKey: true, from: 'reset', to: 'genre' },
    { name: 'Shift+Tab', shiftKey: true, from: 'genre', to: 'chip' },
    { name: 'Shift+Tab', shiftKey: true, from: 'chip', to: 'reset' },
  ])('$name moves from $from to $to', async ({ shiftKey, from, to }) => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, from)

    const event = await press('Tab', { shiftKey })

    expect(focusedId()).toBe(to)
    expect(event.defaultPrevented).toBe(true)
    expect(isOpen(wrapper)).toBe(true)
  })

  it.each([false, true])(
    'keeps the focus on a panel without controls (Shift: %s)',
    async (shiftKey) => {
      const wrapper = mountHarness({ content: '<p>Nothing to filter</p>' })
      await openFrom(wrapper, 'trigger')

      const event = await press('Tab', { shiftKey })

      expect(event.defaultPrevented).toBe(true)
      expect(focusedId()).toBe('panel')
    },
  )

  it('brings Tab back into the panel after the focused control disappeared', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, 'reset')
    await wrapper.get('[data-testid="reset"]').trigger('click')
    expect(document.activeElement).toBe(document.body)

    const event = await press('Tab')

    expect(event.defaultPrevented).toBe(true)
    expect(focusedId()).toBe('chip')
  })

  it('closes on Escape after the focused control disappeared', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, 'reset')
    await wrapper.get('[data-testid="reset"]').trigger('click')

    await press('Escape')

    expect(isOpen(wrapper)).toBe(false)
    expect(focusedId()).toBe('trigger')
  })

  it('keeps a stray Escape from a window listener', async () => {
    const onWindowKeydown = vi.fn()
    window.addEventListener('keydown', onWindowKeydown)
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, 'reset')
    await wrapper.get('[data-testid="reset"]').trigger('click')
    expect(document.activeElement).toBe(document.body)

    await press('a')
    await press('Escape')
    window.removeEventListener('keydown', onWindowKeydown)

    expect(isOpen(wrapper)).toBe(false)
    expect(onWindowKeydown.mock.calls.map(([event]) => event.key)).toEqual(['a'])
  })

  it.each(['Escape', 'Tab'])('leaves %s to another layer that has the focus', async (key) => {
    const onAncestorKeydown = vi.fn()
    const wrapper = mountHarness()
    wrapper.get('[data-testid="ancestor"]').element.addEventListener('keydown', onAncestorKeydown)
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, 'behind')

    const event = await press(key)

    expect(event.defaultPrevented).toBe(false)
    expect(onAncestorKeydown).toHaveBeenCalledTimes(1)
    expect(focusedId()).toBe('behind')
    expect(isOpen(wrapper)).toBe(true)
  })

  it.each([
    { key: 'Escape', focusOutside: 'another control' },
    { key: 'Tab', focusOutside: 'another control' },
    { key: 'Escape', focusOutside: '<body>' },
    { key: 'Tab', focusOutside: '<body>' },
  ])('as a menu, ignores $key while $focusOutside has the focus', async ({ key, focusOutside }) => {
    const outside = document.createElement('button')
    document.body.append(outside)
    const wrapper = mount(Popover, {
      attachTo: document.body,
      props: { open: true },
      slots: { default: '<button role="menuitem">Item</button>' },
    })
    await flushPromises()
    outside.focus()
    if (focusOutside === '<body>') {
      outside.blur()
    }
    const focusedBefore = document.activeElement

    const event = await press(key)

    expect(event.defaultPrevented).toBe(false)
    expect(wrapper.emitted('update:open')).toBeUndefined()
    expect(document.activeElement).toBe(focusedBefore)
    outside.remove()
  })

  it('stays open when Escape only cancels a composition', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, 'genre')

    await press('Escape', { isComposing: true })
    expect(isOpen(wrapper)).toBe(true)
    expect(focusedId()).toBe('genre')

    await press('Escape')
    expect(isOpen(wrapper)).toBe(false)
  })

  it('skips a control that does not take the focus', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    focusOn(wrapper, 'chip')
    const genre = wrapper.get<HTMLElement>('[data-testid="genre"]').element
    const focusGenre = vi.spyOn(genre, 'focus').mockImplementation(() => undefined)

    await press('Tab')

    expect(focusGenre).toHaveBeenCalledTimes(1)
    expect(focusedId()).toBe('reset')
  })

  it('leaves the page its Tab key once closed', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    await press('Escape')
    expect(focusedId()).toBe('trigger')
    wrapper.get<HTMLElement>('[data-testid="trigger"]').element.blur()
    expect(document.activeElement).toBe(document.body)

    const event = await press('Tab')

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves the page its Tab key once unmounted while open', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')
    wrapper.unmount()

    const event = await press('Tab')

    expect(event.defaultPrevented).toBe(false)
  })

  it.each(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'])(
    'leaves %s to the text input',
    async (key) => {
      const wrapper = mountHarness()
      await openFrom(wrapper, 'trigger')
      focusOn(wrapper, 'genre')

      const event = await press(key)

      expect(event.defaultPrevented).toBe(false)
      expect(focusedId()).toBe('genre')
      expect(isOpen(wrapper)).toBe(true)
    },
  )

  it('closes on Escape without letting it reach an ancestor', async () => {
    const onAncestorKeydown = vi.fn()
    const wrapper = mountHarness()
    wrapper.get('[data-testid="ancestor"]').element.addEventListener('keydown', onAncestorKeydown)
    await openFrom(wrapper, 'trigger')
    await press('a')
    expect(onAncestorKeydown).toHaveBeenCalledTimes(1)

    await press('Escape')

    expect(isOpen(wrapper)).toBe(false)
    expect(onAncestorKeydown).toHaveBeenCalledTimes(1)
  })

  it('closes on a backdrop click and returns the focus', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')

    await wrapper.get('[aria-hidden="true"][tabindex="-1"]').trigger('click')
    await flushPromises()

    expect(isOpen(wrapper)).toBe(false)
    expect(focusedId()).toBe('trigger')
  })

  it('stays open when something inside is chosen', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'trigger')

    await wrapper.get('[data-testid="chip"]').trigger('click')

    expect(isOpen(wrapper)).toBe(true)
  })

  it('returns the focus to the remembered element without returnFocusTo', async () => {
    const wrapper = mountHarness()
    await openFrom(wrapper, 'other')

    await press('Escape')

    expect(focusedId()).toBe('other')
  })

  it.each([
    { name: 'another control', focusedAtOpen: 'other' },
    { name: '<body>', focusedAtOpen: undefined },
  ])('prefers returnFocusTo when $name had the focus at open time', async ({ focusedAtOpen }) => {
    const wrapper = mountHarness({ passTrigger: true })
    await openFrom(wrapper, focusedAtOpen)

    await press('Escape')

    expect(focusedId()).toBe('trigger')
  })
})
