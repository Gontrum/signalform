import { describe, expect, it } from 'vitest'
import { SKELETON_CLASS, SKELETON_ON_IMAGE_CLASS } from './skeleton'

const tokensOf = (classes: string): readonly string[] => classes.split(/\s+/)

describe.each([
  ['SKELETON_CLASS', SKELETON_CLASS, 'bg-surface-sunken'],
  ['SKELETON_ON_IMAGE_CLASS', SKELETON_ON_IMAGE_CLASS, 'bg-white/20'],
])('%s', (_name, classes, background) => {
  const tokens = tokensOf(classes)

  it('pulses, but stands still under reduced motion', () => {
    expect(tokens).toContain('animate-pulse')
    expect(tokens).toContain('motion-reduce:animate-none')
  })

  it('leaves the radius to the caller', () => {
    expect(tokens.filter((token) => token.startsWith('rounded'))).toEqual([])
  })

  it(`has ${background} as its only background`, () => {
    expect(tokens.filter((token) => token.startsWith('bg-'))).toEqual([background])
  })
})
