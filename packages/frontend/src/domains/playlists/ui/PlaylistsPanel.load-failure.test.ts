import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import { setupTestEnv } from '@/test-utils'
import PlaylistsPanel from './PlaylistsPanel.vue'

type Reply = { readonly status: number; readonly body: unknown }

const SAVED = '/api/playlists'
const TIDAL = '/api/tidal/playlists'

const emptyList: Reply = { status: 200, body: { playlists: [] } }
const unavailable: Reply = { status: 503, body: { error: 'LMS_UNREACHABLE' } }
const wrongShape: Reply = { status: 200, body: { wrong: 'shape' } }

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()

const reply = (replies: Readonly<Record<string, Reply>>): void => {
  fetchMock.mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    const { pathname } = new URL(url, 'http://localhost')
    const { status, body } = replies[`${init?.method ?? 'GET'} ${pathname}`] ?? unavailable
    return new Response(JSON.stringify(body), { status })
  })
}

const mountPanel = async (): Promise<VueWrapper> => {
  const wrapper = mount(PlaylistsPanel)
  await flushPromises()
  return wrapper
}

const save = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="playlist-name-input"]').setValue('Evening')
  await wrapper.get('[data-testid="playlist-save-button"]').trigger('click')
  await flushPromises()
}

const textOf = (wrapper: VueWrapper, testId: string): string =>
  wrapper.get(`[data-testid="${testId}"]`).text()

const has = (wrapper: VueWrapper, testId: string): boolean =>
  wrapper.find(`[data-testid="${testId}"]`).exists()

describe('PlaylistsPanel — lists that cannot be loaded', () => {
  beforeEach(() => {
    setupTestEnv()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe.each([
    { cause: 'a 503', failure: unavailable },
    { cause: 'an unexpected body', failure: wrongShape },
  ])('after $cause', ({ failure }) => {
    it.each([
      {
        language: 'en' as const,
        saved: 'Something went wrong. Please try again.',
        tidal: 'Tidal playlists could not be loaded.',
      },
      {
        language: 'de' as const,
        saved: 'Etwas ist schiefgelaufen. Bitte erneut versuchen.',
        tidal: 'Tidal-Playlists konnten nicht geladen werden.',
      },
    ])('shows only the error for both lists in $language', async ({ language, saved, tidal }) => {
      useI18nStore().setLanguage(language)
      reply({ [`GET ${SAVED}`]: failure, [`GET ${TIDAL}`]: failure })

      const wrapper = await mountPanel()

      expect(textOf(wrapper, 'playlists-error')).toBe(saved)
      expect(has(wrapper, 'playlists-empty')).toBe(false)
      expect(textOf(wrapper, 'tidal-playlists-error')).toBe(tidal)
      expect(has(wrapper, 'tidal-playlists-empty')).toBe(false)
    })
  })

  it.each([
    {
      language: 'en' as const,
      saved: 'No saved playlists yet',
      tidal: 'No Tidal playlists found',
    },
    {
      language: 'de' as const,
      saved: 'Noch keine gespeicherten Playlists',
      tidal: 'Keine Tidal-Playlists gefunden',
    },
  ])('shows only the empty text for empty lists in $language', async (expected) => {
    useI18nStore().setLanguage(expected.language)
    reply({ [`GET ${SAVED}`]: emptyList, [`GET ${TIDAL}`]: emptyList })

    const wrapper = await mountPanel()

    expect(textOf(wrapper, 'playlists-empty')).toBe(expected.saved)
    expect(has(wrapper, 'playlists-error')).toBe(false)
    expect(textOf(wrapper, 'tidal-playlists-empty')).toBe(expected.tidal)
    expect(has(wrapper, 'tidal-playlists-error')).toBe(false)
  })

  it('keeps the empty text beside the error when only a save fails', async () => {
    reply({ [`GET ${SAVED}`]: emptyList, [`POST ${SAVED}`]: unavailable })
    const wrapper = await mountPanel()

    await save(wrapper)

    expect(textOf(wrapper, 'playlists-error')).toBe('Something went wrong. Please try again.')
    expect(textOf(wrapper, 'playlists-empty')).toBe('No saved playlists yet')
  })

  it('does not claim an empty list when a save fails after a failed load', async () => {
    reply({})
    const wrapper = await mountPanel()

    await save(wrapper)

    expect(has(wrapper, 'playlists-error')).toBe(true)
    expect(has(wrapper, 'playlists-empty')).toBe(false)
  })

  it('keeps the rows on screen when the reload after a save fails', async () => {
    const loaded: Reply = { status: 200, body: { playlists: [{ id: 'a', name: 'Morning' }] } }
    reply({ [`GET ${SAVED}`]: loaded })
    const wrapper = await mountPanel()
    reply({ [`POST ${SAVED}`]: { status: 200, body: {} } })

    await save(wrapper)

    expect(wrapper.findAll('[data-testid="playlist-row"]')).toHaveLength(1)
    expect(textOf(wrapper, 'playlist-row')).toContain('Morning')
    expect(has(wrapper, 'playlists-error')).toBe(true)
  })
})
