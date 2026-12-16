import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { err, ok } from '@signalform/shared'
import { createDeferred, createTestRouter, setupTestEnv } from '@/test-utils'
import { getAlbumDetail } from '@/platform/api/albumApi'
import { getTidalAlbumDetail } from '@/platform/api/tidalAlbumsApi'
import { getAlbumEnrichment } from '@/platform/api/enrichmentApi'
import AlbumDetailView from './AlbumDetailView.vue'

vi.mock('@/platform/api/albumApi', () => ({ getAlbumDetail: vi.fn() }))

vi.mock('@/platform/api/tidalAlbumsApi', () => ({ getTidalAlbumDetail: vi.fn() }))

vi.mock('@/platform/api/enrichmentApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/platform/api/enrichmentApi')>()),
  getAlbumEnrichment: vi.fn(),
}))

type AlbumResult = Awaited<ReturnType<typeof getAlbumDetail>>

const album: AlbumResult = ok({
  id: '42',
  title: 'Dark Side of the Moon',
  artist: 'Pink Floyd',
  releaseYear: 1973,
  coverArtUrl: null,
  tracks: [],
})

const FOCUSABLE = 'a, button, input, select, textarea, summary, [tabindex], [contenteditable]'

const byId = (testId: string): string => `[data-testid="${testId}"]`

enableAutoUnmount(afterEach)

const mountAlbum = async (path = '/album/42'): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [
      { path: '/album/tidal-search', name: 'tidal-search-album', component: AlbumDetailView },
      { path: '/album/:albumId', name: 'album-detail', component: AlbumDetailView },
    ],
    path,
  )
  const wrapper = mount(AlbumDetailView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('AlbumDetailView — skeleton', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.mocked(getAlbumDetail)
      .mockReset()
      .mockReturnValue(new Promise(() => {}))
    vi.mocked(getTidalAlbumDetail)
      .mockReset()
      .mockReturnValue(new Promise(() => {}))
    vi.mocked(getAlbumEnrichment)
      .mockReset()
      .mockResolvedValue(err({ type: 'NOT_FOUND', message: 'none' }))
  })

  it('draws a cover and eight complete track rows while the album loads', async () => {
    const area = (await mountAlbum()).get(byId('loading-state'))

    expect(area.findAll(byId('skeleton-cover'))).toHaveLength(1)
    expect(area.findAll(byId('skeleton-row'))).toHaveLength(8)
    expect(area.findAll(byId('skeleton-badge'))).toHaveLength(8)
    expect(area.findAll(byId('skeleton-duration'))).toHaveLength(8)
  })

  it.each([
    ['success', album, 'album-detail-content'],
    ['not found', err({ type: 'NOT_FOUND', message: 'gone' } as const), 'error-not-found'],
    [
      'a server error',
      err({ type: 'SERVER_ERROR', status: 503, message: 'LMS unreachable' } as const),
      'error-server',
    ],
  ] as const)('gives way to the page on %s', async (_name, result, shown) => {
    const detail = createDeferred<AlbumResult>()
    vi.mocked(getAlbumDetail).mockReturnValue(detail.promise)
    const wrapper = await mountAlbum()
    expect(wrapper.find(byId('album-detail-skeleton')).exists()).toBe(true)
    expect(wrapper.find(byId(shown)).exists()).toBe(false)

    detail.resolve(result)
    await flushPromises()

    expect(wrapper.find(byId('loading-state')).exists()).toBe(false)
    expect(wrapper.find(byId('album-detail-skeleton')).exists()).toBe(false)
    expect(wrapper.find(byId(shown)).exists()).toBe(true)
  })

  it.each([
    ['en', 'Loading…'],
    ['de', 'Wird geladen…'],
  ] as const)('announces the loading exactly once in %s', async (language, text) => {
    setupTestEnv().setLanguage(language)
    const wrapper = await mountAlbum()

    expect(wrapper.findAll('[role="status"]').map((status) => status.text())).toEqual([text])
  })

  it('hides its shapes from screen readers and offers nothing to focus', async () => {
    const wrapper = await mountAlbum()

    expect(
      wrapper.get(byId('album-detail-skeleton')).element.closest('[aria-hidden="true"]'),
    ).not.toBeNull()
    expect(wrapper.get(byId('loading-state')).findAll(FOCUSABLE)).toHaveLength(0)
  })

  it.each([
    ['a local', '/album/42', 1],
    ['a Tidal', '/album/4.0', 0],
  ] as const)('for %s album at %s draws %i year lines', async (_name, path, count) => {
    const wrapper = await mountAlbum(path)

    expect(wrapper.findAll(byId('album-detail-skeleton'))).toHaveLength(1)
    expect(wrapper.findAll(byId('skeleton-year'))).toHaveLength(count)
  })

  it('never waits with a skeleton for a Tidal search album', async () => {
    const wrapper = await mountAlbum('/album/tidal-search?title=Mezzanine&artist=Massive+Attack')

    expect(wrapper.find(byId('album-detail-skeleton')).exists()).toBe(false)
    expect(wrapper.get(byId('album-title')).text()).toBe('Mezzanine')
  })

  it('sizes the button placeholders by the labels of the current language', async () => {
    const i18nStore = setupTestEnv()
    const wrapper = await mountAlbum()
    const labels = (): readonly string[] =>
      wrapper.findAll(byId('skeleton-button')).map((button) => button.text())

    expect(labels()).toEqual(['Play album', 'Queue'])

    i18nStore.setLanguage('de')
    await flushPromises()

    expect(labels()).toEqual(['Album abspielen', 'Warteschlange'])
  })
})
