import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import { ICON_BUTTON_CLASS } from '@/platform/ui/buttons'
import type { TrackResult } from '../core/types'
import SearchResultsList from './SearchResultsList.vue'

const track: TrackResult = {
  id: 'local-1',
  title: 'Have a Cigar',
  artist: 'Pink Floyd',
  album: 'Wish You Were Here',
  source: 'local',
  url: 'track://local-1',
}

describe('SearchResultsList — button styles', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it('styles the track queue button as a shared icon button without extra margin', async () => {
    const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
    const wrapper = mount(SearchResultsList, {
      props: { results: [track] },
      global: { plugins: [router] },
    })

    expect(wrapper.get('[data-testid="add-to-queue-button"]').classes()).toEqual(
      ICON_BUTTON_CLASS.split(' '),
    )
  })
})
