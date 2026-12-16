import { describe, expect, it } from 'vitest'
import { SKELETON_CLASS } from './skeleton'

const tokens = SKELETON_CLASS.split(/\s+/)

describe('skeleton class', () => {
  it('stands still under reduced motion', () => {
    expect(tokens).toContain('motion-reduce:animate-none')
  })

  it('leaves the radius to the caller', () => {
    expect(tokens.filter((token) => token.startsWith('rounded'))).toEqual([])
  })
})
