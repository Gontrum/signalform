import { describe, expect, it } from 'vitest'
import { nextMenuItemIndex } from './menu-navigation'

describe('nextMenuItemIndex', () => {
  it('steps down through the middle of the menu', () => {
    expect(nextMenuItemIndex('ArrowDown', 0, 4)).toBe(1)
    expect(nextMenuItemIndex('ArrowDown', 2, 4)).toBe(3)
  })

  it('steps up through the middle of the menu', () => {
    expect(nextMenuItemIndex('ArrowUp', 3, 4)).toBe(2)
    expect(nextMenuItemIndex('ArrowUp', 1, 4)).toBe(0)
  })

  it('wraps from the last item to the first', () => {
    expect(nextMenuItemIndex('ArrowDown', 3, 4)).toBe(0)
  })

  it('wraps from the first item to the last', () => {
    expect(nextMenuItemIndex('ArrowUp', 0, 4)).toBe(3)
  })

  it.each([-1, 0, 2, 3, 7])('jumps to the first item on Home from index %i', (currentIndex) => {
    expect(nextMenuItemIndex('Home', currentIndex, 4)).toBe(0)
  })

  it.each([-1, 0, 2, 3, 7])('jumps to the last item on End from index %i', (currentIndex) => {
    expect(nextMenuItemIndex('End', currentIndex, 4)).toBe(3)
  })

  it.each(['ArrowDown', 'ArrowUp', 'Home', 'End'])(
    'stays on the only item of a single-item menu for %s',
    (key) => {
      expect(nextMenuItemIndex(key, 0, 1)).toBe(0)
    },
  )

  it.each([-1, -2, 4, 6])('enters at the first item on ArrowDown from index %i', (currentIndex) => {
    expect(nextMenuItemIndex('ArrowDown', currentIndex, 4)).toBe(0)
  })

  it.each([-1, -2, 4, 6])('enters at the last item on ArrowUp from index %i', (currentIndex) => {
    expect(nextMenuItemIndex('ArrowUp', currentIndex, 4)).toBe(3)
  })

  it.each(['ArrowDown', 'ArrowUp', 'Home', 'End'])('moves nowhere for %s without items', (key) => {
    expect(nextMenuItemIndex(key, -1, 0)).toBeUndefined()
    expect(nextMenuItemIndex(key, 0, 0)).toBeUndefined()
    expect(nextMenuItemIndex(key, 0, -1)).toBeUndefined()
  })

  it.each(['ArrowLeft', 'ArrowRight', 'Tab', 'Enter', 'a'])('moves nowhere for %s', (key) => {
    expect(nextMenuItemIndex(key, 1, 4)).toBeUndefined()
    expect(nextMenuItemIndex(key, -1, 4)).toBeUndefined()
  })
})
