import { computed, ref, toValue, watch } from 'vue'
import type { ComputedRef, MaybeRefOrGetter, Ref } from 'vue'
import { searchTags, startGenreRadio } from '@/platform/api/genreRadioApi'
import { findExactGenreName } from '../core/service'

type UseSearchGenreMatchResult = {
  readonly matchedGenre: ComputedRef<string | undefined>
  readonly genreRadioLoading: Ref<boolean>
  readonly genreRadioError: Ref<boolean>
  readonly handleGenreRadioStart: () => Promise<void>
}

export const useSearchGenreMatch = (
  submittedText: MaybeRefOrGetter<string | undefined>,
): UseSearchGenreMatchResult => {
  const foundGenre = ref<string | undefined>(undefined)
  const genreRadioLoading = ref(false)
  const genreRadioError = ref(false)

  watch(
    () => toValue(submittedText),
    async (text, _previous, onCleanup): Promise<void> => {
      foundGenre.value = undefined
      genreRadioError.value = false
      if (text === undefined || text === '') {
        return
      }

      const lookup = new AbortController()
      onCleanup(() => lookup.abort())
      const genres = await searchTags(text)
      if (!lookup.signal.aborted) {
        foundGenre.value = findExactGenreName(text, genres)
      }
    },
    { immediate: true, flush: 'sync' },
  )

  const handleGenreRadioStart = async (): Promise<void> => {
    const genre = foundGenre.value
    if (genre === undefined || genreRadioLoading.value) {
      return
    }

    const textAtStart = toValue(submittedText)
    genreRadioLoading.value = true
    genreRadioError.value = false
    const started = await startGenreRadio(genre).catch(() => null)
    genreRadioLoading.value = false
    genreRadioError.value = started === null && toValue(submittedText) === textAtStart
  }

  return {
    matchedGenre: computed(() => foundGenre.value),
    genreRadioLoading,
    genreRadioError,
    handleGenreRadioStart,
  }
}
