import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TrackRowSkeleton from './TrackRowSkeleton.vue'

const PARTS = [
  'skeleton-number',
  'skeleton-title',
  'skeleton-details',
  'skeleton-badge',
  'skeleton-duration',
  'skeleton-add-space',
] as const

const partsWith = (props: {
  readonly hasBadge?: boolean
  readonly hasDuration?: boolean
}): readonly string[] => {
  const wrapper = mount(TrackRowSkeleton, { props })
  return PARTS.filter((testId) => wrapper.find(`[data-testid="${testId}"]`).exists())
}

describe('TrackRowSkeleton', () => {
  it('draws number, title, details and the add button space by default', () => {
    expect(partsWith({})).toEqual([
      'skeleton-number',
      'skeleton-title',
      'skeleton-details',
      'skeleton-add-space',
    ])
  })

  it('adds the badge only when asked to', () => {
    expect(partsWith({ hasBadge: true })).toEqual(
      PARTS.filter((testId) => testId !== 'skeleton-duration'),
    )
  })

  it('adds the duration only when asked to', () => {
    expect(partsWith({ hasDuration: true })).toEqual(
      PARTS.filter((testId) => testId !== 'skeleton-badge'),
    )
  })
})
