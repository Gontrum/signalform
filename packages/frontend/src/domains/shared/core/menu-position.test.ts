import { describe, expect, it } from 'vitest'
import { menuPosition } from './menu-position'

const viewport = { width: 400, height: 800 } as const
const menuWidth = 200

describe('menuPosition', () => {
  it('opens below an anchor in the upper half, right edges aligned', () => {
    const anchor = { top: 100, right: 380, bottom: 144, left: 336 }
    expect(menuPosition(anchor, viewport, menuWidth)).toStrictEqual({ top: 148, left: 180 })
  })

  it('opens above an anchor in the lower half, measured from the viewport bottom', () => {
    const anchor = { top: 600, right: 380, bottom: 644, left: 336 }
    expect(menuPosition(anchor, viewport, menuWidth)).toStrictEqual({ bottom: 204, left: 180 })
  })

  it('opens below when the anchor centre is exactly the viewport centre', () => {
    const anchor = { top: 378, right: 380, bottom: 422, left: 336 }
    expect(menuPosition(anchor, viewport, menuWidth)).toStrictEqual({ top: 426, left: 180 })
  })

  it('opens above as soon as the anchor centre passes the viewport centre', () => {
    const anchor = { top: 379, right: 380, bottom: 423, left: 336 }
    expect(menuPosition(anchor, viewport, menuWidth)).toStrictEqual({ bottom: 425, left: 180 })
  })

  it('stays right-aligned when the menu starts exactly on the left margin', () => {
    const anchor = { top: 100, right: 208, bottom: 144, left: 164 }
    expect(menuPosition(anchor, viewport, menuWidth).left).toBe(8)
  })

  it('aligns left edges when right alignment would cross the left margin', () => {
    const anchor = { top: 100, right: 207, bottom: 144, left: 163 }
    expect(menuPosition(anchor, viewport, menuWidth).left).toBe(163)
  })

  it('clamps a right-aligned menu to the right margin', () => {
    const anchor = { top: 100, right: 398, bottom: 144, left: 354 }
    expect(menuPosition(anchor, viewport, menuWidth).left).toBe(192)
  })

  it('clamps a left-aligned menu to the right margin', () => {
    const anchor = { top: 100, right: 240, bottom: 144, left: 196 }
    expect(menuPosition(anchor, { width: 320, height: 800 }, 250).left).toBe(62)
  })

  it('clamps a left-aligned menu to the left margin', () => {
    const anchor = { top: 100, right: 46, bottom: 144, left: 2 }
    expect(menuPosition(anchor, viewport, menuWidth).left).toBe(8)
  })

  it('keeps the left margin when the viewport is narrower than the menu', () => {
    const anchor = { top: 100, right: 140, bottom: 144, left: 96 }
    expect(menuPosition(anchor, { width: 150, height: 800 }, menuWidth).left).toBe(8)
  })
})
