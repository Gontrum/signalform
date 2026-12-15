/**
 * AutocompleteDropdown — the listbox name and the footer CTA that repeats the
 * user's query.
 *
 * Every case mounts in English and switches afterwards, because that is the
 * order the app runs in: the language comes from the server config and lands
 * after this dropdown has been set up. Setting it before mounting would let a
 * label read once during setup pass.
 *
 * Own file so AutocompleteDropdown.test.ts stays about props.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

import { nextTick } from 'vue'
import { setupTestEnv } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import type { Language } from '@/types/i18n'
import type { AutocompleteSuggestion } from '../core/types'
import AutocompleteDropdown from './AutocompleteDropdown.vue'

const suggestions: readonly AutocompleteSuggestion[] = [
  { id: '1', type: 'album', artist: 'Massive Attack', album: 'Mezzanine' },
]

const losslessSuggestion: AutocompleteSuggestion = {
  id: '2',
  type: 'album',
  artist: 'Pink Floyd',
  album: 'Animals',
  quality: { format: 'FLAC', bitrate: 1411200, bitDepth: 16, sampleRate: 44100, lossless: true },
}

const mountDropdown = async (
  query: string,
  items: readonly AutocompleteSuggestion[] = suggestions,
): Promise<VueWrapper> => {
  setupTestEnv()

  const wrapper = mount(AutocompleteDropdown, {
    props: { suggestions: items, isLoading: false, isEmpty: false, error: null, query },
  })
  await nextTick()
  return wrapper
}

const switchTo = async (language: Language): Promise<void> => {
  useI18nStore().setLanguage(language)
  await nextTick()
}

const listboxLabel = (wrapper: VueWrapper): string | undefined =>
  wrapper.find('ul[role="listbox"]').attributes('aria-label')

const footerOf = (wrapper: VueWrapper): DOMWrapper<Element> =>
  wrapper.find('[data-testid="autocomplete-footer-hint"]')

const footerText = (wrapper: VueWrapper): string => footerOf(wrapper).text()

describe('AutocompleteDropdown — translated accessible names', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('names the listbox in English', async () => {
    expect(listboxLabel(await mountDropdown('teardrop'))).toBe('Autocomplete suggestions')
  })

  it('names the listbox in German', async () => {
    const wrapper = await mountDropdown('teardrop')

    await switchTo('de')

    expect(listboxLabel(wrapper)).toBe('Suchvorschläge')
  })

  it('keeps the query itself untranslated inside the English footer CTA', async () => {
    expect(footerText(await mountDropdown('teardrop'))).toBe('Search for teardrop')
    expect(footerText(await mountDropdown('unfinished sympathy'))).toBe(
      'Search for unfinished sympathy',
    )
  })

  // Each dropdown is switched on its own: `setupTestEnv` installs a fresh Pinia
  // per mount, so only the most recently mounted one sees a later change.
  it('keeps the query itself untranslated inside the German footer CTA', async () => {
    const short = await mountDropdown('teardrop')
    await switchTo('de')
    expect(footerText(short)).toBe('Nach teardrop suchen')

    const long = await mountDropdown('unfinished sympathy')
    await switchTo('de')
    expect(footerText(long)).toBe('Nach unfinished sympathy suchen')
  })

  it('lets the visible footer caption be its accessible name in both languages', async () => {
    const wrapper = await mountDropdown('teardrop')
    expect(footerOf(wrapper).attributes('aria-label')).toBeUndefined()

    await switchTo('de')

    expect(footerOf(wrapper).attributes('aria-label')).toBeUndefined()
  })

  it('names a lossless suggestion by artist, album and badge in both languages', async () => {
    const wrapper = await mountDropdown('animals', [losslessSuggestion])
    const option = wrapper.get('[data-testid="suggestion-item-0"]')
    const spokenLines = (): readonly string[] =>
      option
        .findAll('div, span')
        .filter(
          (part) =>
            part.element.childElementCount === 0 || part.attributes('aria-label') !== undefined,
        )
        .filter((part) => part.attributes('aria-hidden') !== 'true')
        .map((part) => part.attributes('aria-label') ?? part.text())

    expect(option.attributes('aria-label')).toBeUndefined()
    expect(spokenLines()).toEqual(['Pink Floyd', 'Animals', 'Quality: FLAC 16/44.1 (lossless)'])

    await switchTo('de')

    expect(option.attributes('aria-label')).toBeUndefined()
    expect(spokenLines()).toEqual(['Pink Floyd', 'Animals', 'Verlustfreie Qualität: FLAC 16/44.1'])
  })

  it('hides the placeholder note from assistive tech', async () => {
    const wrapper = await mountDropdown('animals', [losslessSuggestion])

    expect(wrapper.get('[data-testid="suggestion-item-0"] [aria-hidden="true"]').text()).toBe('♪')
  })
})
