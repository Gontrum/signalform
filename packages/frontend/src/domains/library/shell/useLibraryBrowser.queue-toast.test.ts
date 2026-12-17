import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useToastStore } from '@/app/toastStore'
import { addToQueueOutcomes, playNextOutcomes, setupTestEnv } from '@/test-utils'
import { addAlbumToQueue, insertAlbumNext } from '@/platform/api/queueApi'
import { useLibraryBrowser } from './useLibraryBrowser'

vi.mock('@/platform/api/queueApi', () => ({
  addAlbumToQueue: vi.fn(),
  insertAlbumNext: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: (): unknown => ({ query: {} }),
  useRouter: (): unknown => ({ push: vi.fn() }),
}))

const cases = [
  {
    placement: 'end',
    request: addAlbumToQueue,
    other: insertAlbumNext,
    outcomes: addToQueueOutcomes,
  },
  {
    placement: 'next',
    request: insertAlbumNext,
    other: addAlbumToQueue,
    outcomes: playNextOutcomes,
  },
] as const

describe.each(cases)(
  'library — toast after adding an album: $placement',
  ({ placement, request, other, outcomes }) => {
    beforeEach(() => {
      vi.clearAllMocks()
    })

    it.each(outcomes)('$language: "$message"', async (outcome) => {
      setupTestEnv().setLanguage(outcome.language)
      vi.mocked(request).mockResolvedValue(outcome.result)
      const scope = effectScope()
      const browser = scope.run(() => useLibraryBrowser((key) => key))

      await browser?.handleAddToQueue('42', placement)

      expect(request).toHaveBeenCalledExactlyOnceWith('42')
      expect(other).not.toHaveBeenCalled()
      const { message, variant } = outcome
      expect(useToastStore().current).toMatchObject({ message, variant })
      useToastStore().dismiss()
      scope.stop()
    })
  },
)
