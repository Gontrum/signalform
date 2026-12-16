import { describe, expect, it } from 'vitest'
import {
  BUTTON_DANGER_CLASS,
  BUTTON_PRIMARY_CLASS,
  BUTTON_SECONDARY_CLASS,
  ICON_BUTTON_CLASS,
} from './buttons'
import { chipClass } from './chips'
import { SKELETON_CLASS, SKELETON_ON_IMAGE_CLASS } from './skeleton'

const paletteClasses = (classes: string): readonly string[] =>
  classes.split(/\s+/).filter((name) => /(neutral|accent)-\d+/.test(name))

describe('shared class constants', () => {
  it.each([
    ['BUTTON_PRIMARY_CLASS', BUTTON_PRIMARY_CLASS],
    ['BUTTON_SECONDARY_CLASS', BUTTON_SECONDARY_CLASS],
    ['BUTTON_DANGER_CLASS', BUTTON_DANGER_CLASS],
    ['ICON_BUTTON_CLASS', ICON_BUTTON_CLASS],
    ['active chipClass', chipClass(true).join(' ')],
    ['inactive chipClass', chipClass(false).join(' ')],
    ['SKELETON_CLASS', SKELETON_CLASS],
    ['SKELETON_ON_IMAGE_CLASS', SKELETON_ON_IMAGE_CLASS],
  ])('%s names no palette stage', (_name, classes) => {
    expect(paletteClasses(classes)).toEqual([])
  })
})
