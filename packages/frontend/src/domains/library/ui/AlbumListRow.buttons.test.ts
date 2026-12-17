import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import AlbumListRow from './AlbumListRow.vue'
import type { LibraryAlbum } from '@/domains/library/core/types'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import { setupTestEnv } from '@/test-utils'

const album: LibraryAlbum = {
  id: '42',
  title: 'Dark Side of the Moon',
  artist: 'Pink Floyd',
  releaseYear: 1973,
  coverArtUrl: 'http://localhost:9000/music/1/cover.jpg',
}

const HOVER_REVEAL_CLASSES = [
  '[@media(hover:hover)]:opacity-0',
  '[@media(hover:hover)]:focus:opacity-100',
  '[@media(hover:hover)]:group-hover:opacity-100',
] as const

describe('AlbumListRow — button styles', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  describe.each([
    { testId: 'list-row-play-button', ownClasses: [] },
    {
      testId: 'list-row-menu',
      ownClasses: ['[@media(hover:hover)]:aria-expanded:opacity-100'],
    },
  ])('$testId', ({ testId, ownClasses }) => {
    const buttonClasses = (): readonly string[] =>
      mount(AlbumListRow, { props: { album } }).get(`[data-testid="${testId}"]`).classes()

    it('is a shared icon button that keeps its size and its hover reveal', () => {
      expect([...buttonClasses()].sort()).toEqual(
        [
          ...ICON_BUTTON_CLASS.split(' '),
          'flex-shrink-0',
          ...HOVER_REVEAL_CLASSES,
          ...ownClasses,
        ].sort(),
      )
    })

    it('has no accent fill and no border', () => {
      expect(buttonClasses().filter((name) => /^(bg-accent-|border)/.test(name))).toEqual([])
    })

    it('has exactly one transition class', () => {
      expect(buttonClasses().filter((name) => name.startsWith('transition'))).toEqual([
        'transition-colors',
      ])
    })
  })
})
