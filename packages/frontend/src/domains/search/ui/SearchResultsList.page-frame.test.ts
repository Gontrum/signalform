import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import SearchResultsList from './SearchResultsList.vue'
import { setupTestEnv, createTestRouter } from '@/test-utils'

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

vi.mock('@/platform/api/playbackApi', async () => {
  const { mockPlaybackApiModule } = await import('@/test-utils')
  return mockPlaybackApiModule()
})

const HEADING_CLASSES = ['mb-4', 'text-lg', 'font-semibold', 'text-neutral-900']

describe('SearchResultsList — section headings', () => {
  it.each([
    { language: 'en', headings: ['Artists', 'Tags', 'Tracks', 'Albums'] },
    { language: 'de', headings: ['Künstler', 'Tags', 'Titel', 'Alben'] },
  ] as const)('gives all four headings one style in $language', async ({ language, headings }) => {
    setupTestEnv().setLanguage(language)
    const router = await createTestRouter([{ path: '/', component: { template: '<div />' } }])
    const wrapper = mount(SearchResultsList, {
      props: {
        results: [
          {
            id: 'track-1',
            title: 'Money',
            artist: 'Pink Floyd',
            album: 'The Dark Side of the Moon',
            url: 'file:///money.flac',
            source: 'local',
          },
        ],
        albums: [
          {
            id: 'album-1',
            albumId: 'album-1',
            title: 'The Dark Side of the Moon',
            artist: 'Pink Floyd',
            trackCount: 10,
          },
        ],
        artists: [{ name: 'Pink Floyd', artistId: 'artist-1' }],
        tags: [{ query: 'sacd', displayName: 'SACD', albumCount: 3 }],
      },
      global: { plugins: [router] },
    })
    await flushPromises()

    const sectionHeadings = wrapper.findAll('h2')
    expect(sectionHeadings.map((heading) => heading.text())).toEqual(headings)
    expect(sectionHeadings.map((heading) => heading.classes())).toEqual(
      headings.map(() => HEADING_CLASSES),
    )
  })
})
