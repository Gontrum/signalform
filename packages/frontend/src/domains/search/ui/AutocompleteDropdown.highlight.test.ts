import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'

vi.mock('@/platform/api/heroImageApi', async () => {
  const { ok } = await import('@signalform/shared')
  return { getArtistHeroImage: vi.fn().mockResolvedValue(ok(null)) }
})

import { nextTick } from 'vue'
import type { AudioQuality } from '@signalform/shared'
import { setupTestEnv } from '@/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import type { AutocompleteSuggestion } from '../core/types'
import AutocompleteDropdown from './AutocompleteDropdown.vue'

const HIGHLIGHT_CLASSES: readonly string[] = [
  'bg-accent-tint',
  'ring-2',
  'ring-inset',
  'ring-accent',
]

const cdQuality: AudioQuality = {
  format: 'FLAC',
  bitrate: 1411200,
  bitDepth: 16,
  sampleRate: 44100,
  lossless: true,
}

const album = (id: string, quality?: AudioQuality): AutocompleteSuggestion => ({
  id,
  type: 'album',
  artist: 'Pink Floyd',
  album: 'Animals',
  quality,
})

const mountDropdown = (
  suggestions: readonly AutocompleteSuggestion[],
  activeIndex = -1,
  isLoading = false,
): VueWrapper =>
  mount(AutocompleteDropdown, {
    props: { suggestions, isLoading, isEmpty: false, error: null, query: 'animals', activeIndex },
  })

const rowOf = (wrapper: VueWrapper, index: number): DOMWrapper<Element> =>
  wrapper.find(`#suggestion-item-${index}`)

const classesWithin = (row: DOMWrapper<Element>): readonly string[] => [
  ...row.classes(),
  ...row.findAll('*').flatMap((part) => (part.attributes('class') ?? '').split(/\s+/)),
]

const expectHighlighted = (row: DOMWrapper<Element>): void => {
  expect(row.attributes('aria-selected')).toBe('true')
  expect(row.classes()).toEqual(expect.arrayContaining([...HIGHLIGHT_CLASSES]))
  expect(row.classes()).not.toContain('bg-surface-suggestion')
  expect(classesWithin(row)).not.toContain('text-white')
  expect(classesWithin(row)).not.toContain('bg-accent-marker')
}

const expectNotHighlighted = (row: DOMWrapper<Element>): void => {
  expect(row.attributes('aria-selected')).toBe('false')
  expect(row.classes()).toContain('bg-surface-suggestion')
  expect(row.classes().filter((name) => HIGHLIGHT_CLASSES.includes(name))).toEqual([])
}

describe('AutocompleteDropdown — quality badge and highlighted row', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it('shows "FLAC 16/44.1" with a translated name for a 16-bit 44.1 kHz FLAC album', async () => {
    const wrapper = mountDropdown([album('a', cdQuality)])
    const badge = wrapper.get('[data-testid="quality-badge"]')

    expect(badge.text()).toBe('FLAC 16/44.1')
    expect(badge.attributes('aria-label')).toBe('Quality: FLAC 16/44.1 (lossless)')

    useI18nStore().setLanguage('de')
    await nextTick()

    expect(badge.text()).toBe('FLAC 16/44.1')
    expect(badge.attributes('aria-label')).toBe('Verlustfreie Qualität: FLAC 16/44.1')
  })

  it('shows no badge for lossy or missing quality', () => {
    const lossy: AudioQuality = {
      format: 'MP3',
      bitrate: 320000,
      sampleRate: 44100,
      lossless: false,
    }
    const wrapper = mountDropdown([album('lossy', lossy), album('missing')])

    expect(wrapper.findAll('[data-testid^="suggestion-item-"]')).toHaveLength(2)
    expect(wrapper.find('[data-testid="quality-badge"]').exists()).toBe(false)
  })

  it('highlights only the active suggestion', () => {
    const wrapper = mountDropdown([album('a', cdQuality), album('b', cdQuality)], 1)

    expectNotHighlighted(rowOf(wrapper, 0))
    expectHighlighted(rowOf(wrapper, 1))
    expectNotHighlighted(rowOf(wrapper, 2))
  })

  it('highlights only the footer when it is active', () => {
    const wrapper = mountDropdown([album('a', cdQuality), album('b')], 2)

    expectNotHighlighted(rowOf(wrapper, 0))
    expectNotHighlighted(rowOf(wrapper, 1))
    expectHighlighted(wrapper.find('[data-testid="autocomplete-footer-hint"]'))
  })

  it('highlights nothing without an active index', () => {
    const wrapper = mountDropdown([album('a', cdQuality)])

    expectNotHighlighted(rowOf(wrapper, 0))
    expectNotHighlighted(rowOf(wrapper, 1))
  })

  it('uses the darker muted text for the album line and the loading state', () => {
    const albumLine = rowOf(mountDropdown([album('a')], 0), 0)
      .findAll('div')
      .find((part) => part.text() === 'Animals' && part.element.childElementCount === 0)
    expect(albumLine?.classes()).toContain('text-text-muted')

    const loading = mountDropdown([], -1, true).get('[data-testid="loading-state"]')
    expect(loading.classes()).toContain('text-text-muted')
  })
})
