import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { BUTTON_BASE_CLASS } from '@/platform/ui/buttons'
import { CHIP_CLASS } from '@/platform/ui/chips'
import { SKELETON_CLASS } from '@/platform/ui/skeleton'
import ButtonSkeleton from './ButtonSkeleton.vue'

const LABEL = '[data-testid="skeleton-label"]'
const ICON = '[data-testid="skeleton-icon"]'

const tokens = (classes: string): readonly string[] => classes.split(/\s+/)

describe('ButtonSkeleton', () => {
  it('carries the label for its width, but invisibly', () => {
    const wrapper = mount(ButtonSkeleton, { props: { label: 'Play album', shape: 'primary' } })

    expect(wrapper.text()).toBe('Play album')
    expect(wrapper.get(LABEL).text()).toBe('Play album')
    expect(wrapper.get(LABEL).classes()).toContain('invisible')
  })

  it.each([
    ['primary', BUTTON_BASE_CLASS, false],
    ['secondary', BUTTON_BASE_CLASS, true],
    ['chip', CHIP_CLASS, true],
  ] as const)('as %s has the classes of the real control', (shape, real, hasBorder) => {
    const classes = mount(ButtonSkeleton, { props: { label: 'x', shape } }).classes()

    expect(classes).toEqual(expect.arrayContaining([...tokens(real), ...tokens(SKELETON_CLASS)]))
    expect(classes.includes('border')).toBe(hasBorder)
    expect(classes.includes('border-transparent')).toBe(hasBorder)
  })

  it.each([
    [true, 1],
    [false, 0],
  ])('with hasIcon %s reserves %i icons', (hasIcon, count) => {
    const wrapper = mount(ButtonSkeleton, { props: { label: 'x', shape: 'primary', hasIcon } })

    expect(wrapper.findAll(ICON)).toHaveLength(count)
  })

  it.each(['primary', 'secondary', 'chip'] as const)(
    'as %s changes its colour at once, without the transition of the control',
    (shape) => {
      const classes = mount(ButtonSkeleton, { props: { label: 'x', shape } }).classes()

      expect(classes).toContain('transition-none!')
    },
  )

  it.each(['primary', 'secondary', 'chip'] as const)(
    'as %s on an image changes only its background',
    (shape) => {
      const plain = mount(ButtonSkeleton, { props: { label: 'x', shape } }).classes()
      const onImage = mount(ButtonSkeleton, { props: { label: 'x', shape, onImage: true } })

      expect(plain).toContain('bg-surface-sunken')
      expect(onImage.classes()).toEqual(
        plain.map((name) => (name === 'bg-surface-sunken' ? 'bg-white/20' : name)),
      )
    },
  )
})
