import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useI18nStore } from './i18nStore'

const stubBrowserLanguage = (language: string): void => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
}

describe('i18nStore', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('lang')
    stubBrowserLanguage('en-US')
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses English as default language', () => {
    const store = useI18nStore()
    expect(store.currentLanguage).toBe('en')
    expect(store.t('settings.title')).toBe('Settings')
  })

  it('returns German translations when language is set to de', () => {
    const store = useI18nStore()

    store.setLanguage('de')

    expect(store.currentLanguage).toBe('de')
    expect(store.t('settings.title')).toBe('Einstellungen')
    expect(store.t('settings.saveSuccess')).toBe('Einstellungen gespeichert')
  })

  it('initializes language from config when valid', () => {
    const store = useI18nStore()

    store.initLanguageFromConfig('de')
    expect(store.currentLanguage).toBe('de')

    store.initLanguageFromConfig('en')
    expect(store.currentLanguage).toBe('en')
  })

  it('falls back to default language when config language is invalid', () => {
    const store = useI18nStore()

    store.initLanguageFromConfig(null)
    expect(store.currentLanguage).toBe('en')
  })

  it.each([
    ['de', 'de'],
    ['de-DE', 'de'],
    ['de-AT', 'de'],
    ['en-GB', 'en'],
    ['fr-FR', 'en'],
  ] as const)('starts a %s browser in %s', (browserLanguage, expected) => {
    stubBrowserLanguage(browserLanguage)

    const store = useI18nStore()

    expect(store.currentLanguage).toBe(expected)
    expect(document.documentElement.lang).toBe(expected)
  })

  it.each([
    ['de-DE', 'en', 'de'],
    ['fr-FR', 'de', 'en'],
  ] as const)(
    'falls back to the %s browser language when the config has none',
    (browserLanguage, previous, expected) => {
      stubBrowserLanguage(browserLanguage)
      const store = useI18nStore()
      store.setLanguage(previous)

      store.initLanguageFromConfig(undefined)

      expect(store.currentLanguage).toBe(expected)
      expect(document.documentElement.lang).toBe(expected)
    },
  )

  it('keeps the document language in sync right after every change', () => {
    const store = useI18nStore()
    expect(document.documentElement.lang).toBe('en')

    store.setLanguage('de')
    expect(document.documentElement.lang).toBe('de')

    store.initLanguageFromConfig('en')
    expect(document.documentElement.lang).toBe('en')
  })

  it('returns the key if translation is missing', () => {
    const store = useI18nStore()

    // @ts-expect-error intentionally exercises missing-key fallback
    expect(store.t('non.existing.key')).toBe('non.existing.key')
  })
})
