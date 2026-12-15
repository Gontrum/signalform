import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { Language } from '@/types/i18n'
import { getMessage, type MessageKey } from '@/i18n'

const browserLanguage = (): Language => (/^de(-|$)/i.test(navigator.language) ? 'de' : 'en')

export const useI18nStore = defineStore('i18n', () => {
  const currentLanguage = ref<Language>(browserLanguage())

  watch(
    currentLanguage,
    (language) => {
      document.documentElement.setAttribute('lang', language)
    },
    { immediate: true, flush: 'sync' },
  )

  const setLanguage = (language: Language): void => {
    currentLanguage.value = language
  }

  const initLanguageFromConfig = (language: Language | null | undefined): void => {
    currentLanguage.value = language === 'de' || language === 'en' ? language : browserLanguage()
  }

  const t = computed(() => {
    return (key: MessageKey): string => {
      return getMessage(currentLanguage.value, key)
    }
  })

  return {
    currentLanguage,
    setLanguage,
    initLanguageFromConfig,
    t,
  }
})
