import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

const { mockGetConfig, mockGetTagAlbumsPage } = vi.hoisted(() => ({
  mockGetConfig: vi.fn(),
  mockGetTagAlbumsPage: vi.fn(),
}))

vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))
vi.mock('@/platform/api/tagsApi', () => ({ getTagAlbumsPage: mockGetTagAlbumsPage }))

describe('SearchPanel — retry after a failed tag request', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    mockGetConfig.mockResolvedValue(ok({ personalRadioEnabled: false }))
  })

  it('loads the albums when the retry button is clicked', async () => {
    mockGetTagAlbumsPage
      .mockResolvedValueOnce(
        err({
          type: 'SERVER_ERROR',
          status: 503,
          message: 'Discogs unreachable',
          code: 'DISCOGS_UNREACHABLE',
        }),
      )
      .mockResolvedValueOnce(
        ok({
          albums: [
            {
              artist: 'Pink Floyd',
              title: 'Wish You Were Here',
              year: 1975,
              coverArtUrl: '/api/playback/cover?src=pink-floyd',
              source: 'tidal',
            },
          ],
          hasMore: false,
          totalCandidates: 1,
        }),
      )
    const router = await createTestRouter(
      [{ path: '/', name: 'home', component: SearchPanel }],
      '/?tag=sacd',
    )
    const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.get('[data-testid="error-state"] p').text()).toBe(
      'Discogs is unreachable — please try again.',
    )

    await wrapper.get('[data-testid="tag-albums-retry"]').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[data-testid="tag-album-title"]').map((el) => el.text())).toEqual([
      'Wish You Were Here',
    ])
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false)
  })
})
