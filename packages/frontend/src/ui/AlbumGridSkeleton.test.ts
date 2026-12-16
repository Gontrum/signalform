import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AlbumGridSkeleton from './AlbumGridSkeleton.vue'

describe('AlbumGridSkeleton', () => {
  it('draws six covers, each followed by the caption of the caller', () => {
    const wrapper = mount(AlbumGridSkeleton, { slots: { default: '<i class="caption" />' } })

    const tiles = wrapper.findAll('[data-testid="skeleton-tile"]')
    expect(tiles).toHaveLength(6)
    expect(
      tiles.map((tile) => [
        tile.findAll('[data-testid="skeleton-cover"]').length,
        tile.findAll('.caption').length,
      ]),
    ).toEqual(Array.from({ length: 6 }, () => [1, 1]))
  })

  it.each([
    [true, 1],
    [false, 0],
  ])('with hasHeading %s draws %i heading lines', (hasHeading, count) => {
    const wrapper = mount(AlbumGridSkeleton, { props: { hasHeading } })

    expect(wrapper.findAll('[data-testid="skeleton-heading"]')).toHaveLength(count)
  })
})
