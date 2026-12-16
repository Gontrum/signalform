import { describe, expect, it } from 'vitest'
import {
  BUTTON_DANGER_CLASS,
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from './buttons'

const tokens = (classes: string): readonly string[] => classes.split(/\s+/)

const textButtons = [
  ['BUTTON_PRIMARY_CLASS', BUTTON_PRIMARY_CLASS],
  ['BUTTON_SECONDARY_CLASS', BUTTON_SECONDARY_CLASS],
  ['BUTTON_DANGER_CLASS', BUTTON_DANGER_CLASS],
] as const

const allButtons = [...textButtons, ['ICON_BUTTON_CLASS', ICON_BUTTON_CLASS]] as const

describe('button classes', () => {
  it.each(allButtons)('%s has the minimum touch height', (_name, classes) => {
    expect(tokens(classes)).toContain('min-h-11')
  })

  it.each(allButtons)('%s has exactly one disabled opacity', (_name, classes) => {
    expect(tokens(classes).filter((token) => token.startsWith('disabled:opacity-'))).toEqual([
      'disabled:opacity-50',
    ])
  })

  it.each(allButtons)('%s carries no outline or ring class', (_name, classes) => {
    expect(tokens(classes).filter((token) => /outline|ring/.test(token))).toEqual([])
  })

  it.each(textButtons)('%s has the text button radius', (_name, classes) => {
    expect(tokens(classes)).toContain('rounded-lg')
  })

  it.each(textButtons)('%s keeps a wrapped label away from its border', (_name, classes) => {
    expect(tokens(classes)).toContain('py-2')
  })

  it('gives the icon button a round shape and the minimum touch width', () => {
    expect(tokens(ICON_BUTTON_CLASS)).toEqual(expect.arrayContaining(['min-w-11', 'rounded-full']))
  })

  it('gives the icon button exactly one pressed opacity', () => {
    expect(
      tokens(ICON_BUTTON_CLASS).filter((token) => token.startsWith('active:opacity-')),
    ).toEqual(['active:opacity-50'])
  })

  it('fills the primary button with the accent fill only', () => {
    const primary = tokens(BUTTON_PRIMARY_CLASS)

    expect(primary).toContain('bg-accent-fill')
    expect(primary).not.toContain('bg-accent-marker')
    expect(primary).not.toContain('bg-selected')
  })
})
