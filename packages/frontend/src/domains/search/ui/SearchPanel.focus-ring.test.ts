import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { setupTestEnv, createTestRouter } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

const { mockGetConfig } = vi.hoisted(() => ({ mockGetConfig: vi.fn() }))

vi.mock('@/platform/api/libraryApi', () => ({
  getLibraryAlbums: vi.fn(async () => ok({ albums: [], hasMore: false })),
}))
vi.mock('@/platform/api/configApi', () => ({ getConfig: mockGetConfig }))

const searchInputClasses = async (): Promise<readonly string[]> => {
  const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
  const wrapper = mount(SearchPanel, { global: { plugins: [router] } })
  return wrapper.get('[data-testid="search-input"]').classes()
}

describe('SearchPanel — search input focus ring', () => {
  beforeEach(() => {
    setupTestEnv()
    mockGetConfig.mockResolvedValue(ok({ personalRadioEnabled: false }))
  })

  it('draws the focus ring inside the input, where the results scroller cannot clip it', async () => {
    const classes = await searchInputClasses()

    expect(classes).toEqual(
      expect.arrayContaining([
        'focus:ring-2',
        'focus:ring-inset',
        'focus:ring-accent-marker',
        'focus:border-accent-marker',
      ]),
    )
    expect(classes.filter((name) => name.includes('ring-offset'))).toEqual([])
  })

  it('uses the readable placeholder colour', async () => {
    const classes = await searchInputClasses()

    expect(classes.filter((name) => name.startsWith('placeholder:'))).toEqual([
      'placeholder:text-text-faint',
    ])
  })
})
