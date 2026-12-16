import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useToastStore } from '@/app/toastStore'
import { addToQueueOutcomes, setupTestEnv } from '@/test-utils'
import { addAlbumToQueue } from '@/platform/api/queueApi'
import { useLibraryBrowser } from './useLibraryBrowser'

vi.mock('@/platform/api/queueApi', () => ({ addAlbumToQueue: vi.fn() }))

vi.mock('vue-router', () => ({
  useRoute: (): unknown => ({ query: {} }),
  useRouter: (): unknown => ({ push: vi.fn() }),
}))

describe('library — toast after adding an album', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each(addToQueueOutcomes)('$language: "$message"', async (outcome) => {
    setupTestEnv().setLanguage(outcome.language)
    vi.mocked(addAlbumToQueue).mockResolvedValue(outcome.result)
    const scope = effectScope()
    const browser = scope.run(() => useLibraryBrowser((key) => key))

    await browser?.handleAddToQueue('42')

    expect(addAlbumToQueue).toHaveBeenCalledExactlyOnceWith('42')
    const { message, variant } = outcome
    expect(useToastStore().current).toMatchObject({ message, variant })
    useToastStore().dismiss()
    scope.stop()
  })
})
