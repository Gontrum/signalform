import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import type { Router } from 'vue-router'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import {
  getArtistByName,
  getArtistTidalReleases,
  getArtistTopAlbums,
  type ArtistByNameAlbum,
} from '@/platform/api/artistApi'
import UnifiedArtistView from './UnifiedArtistView.vue'

vi.mock('@/platform/api/artistApi', async () => {
  const { err } = await import('@signalform/shared')
  return {
    getArtistByName: vi.fn(),
    getArtistTidalReleases: vi.fn(),
    getArtistTopTracks: vi.fn(async () => err({ type: 'NOT_FOUND', message: 'none' })),
    getArtistTopAlbums: vi.fn(),
    startArtistRadio: vi.fn(),
  }
})

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => {
  const { err } = await import('@signalform/shared')
  const missing = err({ type: 'NOT_FOUND', message: 'none' })
  return {
    ...(await importOriginal<typeof import('@/platform/api/enrichmentApi')>()),
    getArtistEnrichment: vi.fn(async () => missing),
    getSimilarArtists: vi.fn(async () => missing),
  }
})

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn(async () => ok(null)) }
})

type ReleasesResult = Awaited<ReturnType<typeof getArtistTidalReleases>>

const byId = (testId: string): string => `[data-testid="${testId}"]`

const release = (id: string, title: string): ArtistByNameAlbum => ({
  id,
  title,
  artist: 'Radiohead',
  source: 'tidal',
})

const SINGLES = [
  release('6.3.2.0', 'Lotus Flower'),
  release('6.3.2.1', 'Creep'),
  release('6.3.2.2', 'Burn the Witch'),
]
const COMPILATIONS = [release('6.3.3.0', 'The Best Of'), release('6.3.3.1', 'Mixtape')]

const releases = (
  singles: readonly ArtistByNameAlbum[],
  compilations: readonly ArtistByNameAlbum[],
): ReleasesResult => ok({ singles, compilations })

const givenAlbums = (
  localAlbums: readonly ArtistByNameAlbum[],
  tidalAlbums: readonly ArtistByNameAlbum[],
): void => {
  vi.mocked(getArtistByName).mockResolvedValue(ok({ localAlbums, tidalAlbums }))
}

enableAutoUnmount(afterEach)

const mountArtist = async (): Promise<{
  readonly wrapper: VueWrapper
  readonly router: Router
}> => {
  const router = await createTestRouter(
    [
      { path: '/artist/unified', name: 'unified-artist', component: UnifiedArtistView },
      { path: '/album/:albumId', name: 'album-detail', component: { template: '<div />' } },
    ],
    '/artist/unified?name=Radiohead',
  )
  const wrapper = mount(UnifiedArtistView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

const titlesIn = (wrapper: VueWrapper, section: string): readonly string[] =>
  wrapper.findAll(`${byId(section)} ${byId('album-title')}`).map((node) => node.text())

const isShown = (wrapper: VueWrapper, testId: string): boolean =>
  wrapper.find(byId(testId)).exists()

describe('UnifiedArtistView — singles and compilations', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(getArtistByName).mockReset()
    givenAlbums([release('42', 'Pablo Honey')], [release('6.3.1.0', 'Kid A')])
    vi.mocked(getArtistTidalReleases).mockReset().mockResolvedValue(releases(SINGLES, COMPILATIONS))
    vi.mocked(getArtistTopAlbums)
      .mockReset()
      .mockResolvedValue(
        ok({
          artist: 'Radiohead',
          albums: ['Creep', 'Lotus Flower', 'Burn the Witch'].map((title, index) => ({
            title,
            artist: 'Radiohead',
            playcount: 100,
            rank: index + 1,
          })),
        }),
      )
  })

  it('lists each kind of release in its own section, after the albums', async () => {
    const { wrapper } = await mountArtist()

    expect(getArtistTidalReleases).toHaveBeenCalledExactlyOnceWith('Radiohead')
    expect(titlesIn(wrapper, 'tidal-singles-section')).toEqual(SINGLES.map(({ title }) => title))
    expect(titlesIn(wrapper, 'tidal-compilations-section')).toEqual(
      COMPILATIONS.map(({ title }) => title),
    )
    expect(wrapper.findAll('section').map((node) => node.attributes('data-testid'))).toEqual([
      'local-section',
      'tidal-section',
      'tidal-singles-section',
      'tidal-compilations-section',
    ])
  })

  it.each([
    ['singles', releases([], COMPILATIONS), false, true],
    ['compilations', releases(SINGLES, []), true, false],
  ] as const)('hides the section without %s', async (_name, result, singles, compilations) => {
    vi.mocked(getArtistTidalReleases).mockResolvedValue(result)
    const { wrapper } = await mountArtist()

    expect(isShown(wrapper, 'tidal-singles-section')).toBe(singles)
    expect(isShown(wrapper, 'tidal-compilations-section')).toBe(compilations)
  })

  it.each([
    ['single', 'tidal-single-item', '6.3.2.1'],
    ['compilation', 'tidal-compilation-item', '6.3.3.1'],
  ])('opens the album page of a tapped %s', async (_name, item, albumId) => {
    const { wrapper, router } = await mountArtist()

    await wrapper.findAll(byId(item))[1]!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('album-detail')
    expect(router.currentRoute.value.params['albumId']).toBe(albumId)
  })

  it('replaces only the cover that fails to load', async () => {
    vi.mocked(getArtistTidalReleases).mockResolvedValue(
      releases(
        SINGLES.map((single) => ({ ...single, coverArtUrl: `https://images.test/${single.id}` })),
        [],
      ),
    )
    const { wrapper } = await mountArtist()

    await wrapper.get('img[src="https://images.test/6.3.2.1"]').trigger('error')

    expect(
      wrapper
        .findAll(`${byId('tidal-singles-section')} img`)
        .map((image) => image.attributes('src')),
    ).toEqual(['https://images.test/6.3.2.0', 'https://images.test/6.3.2.2'])
  })

  it('sorts both sections with the buttons of the albums', async () => {
    const { wrapper } = await mountArtist()

    await wrapper.get(byId('artist-sort-title')).trigger('click')
    expect(titlesIn(wrapper, 'tidal-singles-section')).toEqual([
      'Burn the Witch',
      'Creep',
      'Lotus Flower',
    ])
    expect(titlesIn(wrapper, 'tidal-compilations-section')).toEqual(['Mixtape', 'The Best Of'])

    await wrapper.get(byId('artist-sort-popularity')).trigger('click')
    expect(titlesIn(wrapper, 'tidal-singles-section')).toEqual([
      'Creep',
      'Lotus Flower',
      'Burn the Witch',
    ])
  })

  it('shows the albums while the releases are still loading', async () => {
    vi.mocked(getArtistTidalReleases).mockReturnValue(new Promise(() => {}))
    const { wrapper } = await mountArtist()

    expect(titlesIn(wrapper, 'local-section')).toEqual(['Pablo Honey'])
    expect(titlesIn(wrapper, 'tidal-section')).toEqual(['Kid A'])
  })

  it('requests the releases without waiting for the albums', async () => {
    vi.mocked(getArtistByName).mockReturnValue(new Promise(() => {}))
    await mountArtist()

    expect(getArtistTidalReleases).toHaveBeenCalledExactlyOnceWith('Radiohead')
  })

  it('keeps the albums when the releases fail', async () => {
    vi.mocked(getArtistTidalReleases).mockResolvedValue(
      err({ type: 'SERVER_ERROR', status: 503, message: 'down' }),
    )
    const { wrapper } = await mountArtist()

    expect(titlesIn(wrapper, 'local-section')).toEqual(['Pablo Honey'])
    expect(titlesIn(wrapper, 'tidal-section')).toEqual(['Kid A'])
    expect(isShown(wrapper, 'tidal-singles-section')).toBe(false)
    expect(isShown(wrapper, 'tidal-compilations-section')).toBe(false)
    expect(isShown(wrapper, 'error-state')).toBe(false)
  })

  it('never calls an artist with only singles empty', async () => {
    givenAlbums([], [])
    const pending = createDeferred<ReleasesResult>()
    vi.mocked(getArtistTidalReleases).mockReturnValue(pending.promise)
    const { wrapper } = await mountArtist()
    expect(isShown(wrapper, 'artist-name')).toBe(true)
    expect(isShown(wrapper, 'no-albums-message')).toBe(false)
    expect(isShown(wrapper, 'artist-sort-title')).toBe(false)

    pending.resolve(releases(SINGLES, []))
    await flushPromises()

    expect(isShown(wrapper, 'no-albums-message')).toBe(false)
    expect(isShown(wrapper, 'artist-sort-title')).toBe(true)
  })

  it.each([
    ['are empty', releases([], [])],
    ['fail', err({ type: 'SERVER_ERROR', status: 503, message: 'down' } as const)],
  ])('calls an artist without albums empty once the releases %s', async (_name, result) => {
    givenAlbums([], [])
    const pending = createDeferred<ReleasesResult>()
    vi.mocked(getArtistTidalReleases).mockReturnValue(pending.promise)
    const { wrapper } = await mountArtist()
    expect(isShown(wrapper, 'no-albums-message')).toBe(false)

    pending.resolve(result)
    await flushPromises()

    expect(isShown(wrapper, 'no-albums-message')).toBe(true)
    expect(isShown(wrapper, 'artist-sort-title')).toBe(false)
  })

  it('drops the releases of the previous artist, shown or still on their way', async () => {
    givenAlbums([], [])
    const lateB = createDeferred<ReleasesResult>()
    const pendingC = createDeferred<ReleasesResult>()
    vi.mocked(getArtistTidalReleases).mockImplementation(async (name) => {
      if (name === 'Portishead') return await lateB.promise
      if (name === 'Massive Attack') return await pendingC.promise
      return releases(SINGLES, COMPILATIONS)
    })
    const { wrapper, router } = await mountArtist()
    expect(isShown(wrapper, 'tidal-singles-section')).toBe(true)

    await router.push('/artist/unified?name=Portishead')
    await flushPromises()
    expect(wrapper.get(byId('artist-name')).text()).toBe('Portishead')
    expect(isShown(wrapper, 'tidal-singles-section')).toBe(false)

    await router.push('/artist/unified?name=Massive+Attack')
    await flushPromises()
    lateB.resolve(releases([release('6.4.2.0', 'Glory Box')], []))
    await flushPromises()
    expect(wrapper.get(byId('artist-name')).text()).toBe('Massive Attack')
    expect(isShown(wrapper, 'tidal-singles-section')).toBe(false)
    expect(isShown(wrapper, 'no-albums-message')).toBe(false)

    pendingC.resolve(releases([release('6.5.2.0', 'Teardrop')], []))
    await flushPromises()
    expect(titlesIn(wrapper, 'tidal-singles-section')).toEqual(['Teardrop'])
  })
})
