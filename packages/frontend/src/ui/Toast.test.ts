import { describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import Toast from './Toast.vue'

const mountToast = (
  props: { readonly variant?: 'info' | 'error'; readonly actionLabel?: string } = {},
): VueWrapper => mount(Toast, { props: { message: 'Added to queue', variant: 'info', ...props } })

describe('Toast', () => {
  it('shows an info message without an icon or a button', () => {
    const wrapper = mountToast()

    expect(wrapper.get('[data-testid="toast-message"]').text()).toBe('Added to queue')
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('marks an error with an icon', () => {
    const wrapper = mountToast({ variant: 'error' })

    expect(wrapper.get('[data-testid="toast-error-icon"]').attributes('aria-hidden')).toBe('true')
  })

  it('is no live region of its own', () => {
    const wrapper = mountToast({ variant: 'error' })

    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('aria-live')).toBeUndefined()
  })

  it('emits action when the action button is pressed', async () => {
    const wrapper = mountToast({ actionLabel: 'Undo' })
    const button = wrapper.get('[data-testid="toast-action"]')
    expect(button.text()).toBe('Undo')
    expect(button.classes()).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11', 'underline']))

    await button.trigger('click')

    expect(wrapper.emitted('action')).toHaveLength(1)
  })

  it('lets pointer events through without an action', () => {
    const classes = mountToast().classes()

    expect(classes).toContain('pointer-events-none')
    expect(classes).not.toContain('pointer-events-auto')
  })

  it('takes pointer events with an action', () => {
    const classes = mountToast({ actionLabel: 'Undo' }).classes()

    expect(classes).toContain('pointer-events-auto')
    expect(classes).not.toContain('pointer-events-none')
  })

  it('emits hold on pointer enter and release on pointer leave', async () => {
    const wrapper = mountToast({ actionLabel: 'Undo' })

    await wrapper.trigger('pointerenter')
    expect(wrapper.emitted('hold')).toHaveLength(1)
    expect(wrapper.emitted('release')).toBeUndefined()

    await wrapper.trigger('pointerleave')
    expect(wrapper.emitted('release')).toHaveLength(1)
  })

  it('stays held until both hover and focus are gone', async () => {
    const wrapper = mountToast({ actionLabel: 'Undo' })

    await wrapper.trigger('pointerenter')
    await wrapper.get('button').trigger('focusin')
    await wrapper.trigger('pointerleave')
    expect(wrapper.emitted('hold')).toHaveLength(1)
    expect(wrapper.emitted('release')).toBeUndefined()

    await wrapper.get('button').trigger('focusout')
    expect(wrapper.emitted('release')).toHaveLength(1)
  })
})
