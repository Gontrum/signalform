/**
 * useSearchPanel — Loved Tracks Radio action unit tests
 *
 * Exercises startLovedRadioMode directly by calling the composable outside a
 * component, with all I/O dependencies (router, stores, APIs) mocked.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ok } from '@signalform/shared'
import { createPinia, setActivePinia } from 'pinia'
import { useToastStore } from '@/app/toastStore'

const { mockStartLovedRadio, mockStartPersonalRadio, mockStartGenreRadio, mockGetConfig } =
  vi.hoisted(() => ({
    mockStartLovedRadio: vi.fn(),
    mockStartPersonalRadio: vi.fn(),
    mockStartGenreRadio: vi.fn(),
    mockGetConfig: vi.fn(),
  }))

vi.mock('@/platform/api/lovedRadioApi', () => ({
  startLovedRadio: mockStartLovedRadio,
}))

vi.mock('@/platform/api/personalRadioApi', () => ({
  startPersonalRadio: mockStartPersonalRadio,
}))

vi.mock('@/platform/api/genreRadioApi', () => ({
  startGenreRadio: mockStartGenreRadio,
}))

vi.mock('@/platform/api/configApi', () => ({
  getConfig: mockGetConfig,
}))

vi.mock('@/platform/api/playbackApi', () => ({
  playAlbum: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: (): { readonly query: Record<string, string> } => ({ query: {} }),
  useRouter: (): {
    readonly push: ReturnType<typeof vi.fn>
    readonly replace: ReturnType<typeof vi.fn>
  } => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}))

vi.mock('./useSearchStore', () => ({
  useSearchStore: (): Record<string, unknown> => ({
    fullResults: null,
    searchQuery: '',
    autocompleteSuggestions: [],
    hasSuggestions: false,
    clearAutocompleteSuggestions: vi.fn(),
    clearFullResults: vi.fn(),
  }),
}))

vi.mock('@/domains/playback/shell/usePlaybackStore', () => ({
  usePlaybackStore: (): Record<string, unknown> => ({
    play: vi.fn(),
    pause: vi.fn(),
  }),
}))

import { useSearchPanel } from './useSearchPanel'

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mockGetConfig.mockResolvedValue(ok({ personalRadioEnabled: true }))
})

describe('useSearchPanel — startLovedRadioMode', () => {
  it('calls the loved-radio API and clears loading on success', async () => {
    mockStartLovedRadio.mockResolvedValue({ tracksAdded: 5 })

    const { startLovedRadioMode, lovedRadioLoading } = useSearchPanel()

    const pending = startLovedRadioMode()
    expect(lovedRadioLoading.value).toBe(true)

    await pending

    expect(mockStartLovedRadio).toHaveBeenCalledOnce()
    expect(lovedRadioLoading.value).toBe(false)
    expect(useToastStore().current).toBeUndefined()
  })

  it('shows an error toast when the API returns null', async () => {
    mockStartLovedRadio.mockResolvedValue(null)

    const { startLovedRadioMode, lovedRadioLoading } = useSearchPanel()

    await startLovedRadioMode()

    expect(mockStartLovedRadio).toHaveBeenCalledOnce()
    expect(lovedRadioLoading.value).toBe(false)
    expect(useToastStore().current).toMatchObject({
      message: 'Could not start Loved Tracks Radio',
      variant: 'error',
    })
  })

  it('closes its previous error toast before a new attempt', async () => {
    mockStartLovedRadio.mockResolvedValueOnce(null)

    const panel = useSearchPanel()
    await panel.startLovedRadioMode()
    expect(useToastStore().current).toBeDefined()

    mockStartLovedRadio.mockResolvedValueOnce({ tracksAdded: 2 })
    const pending = panel.startLovedRadioMode()
    expect(useToastStore().current).toBeUndefined()
    await pending

    expect(useToastStore().current).toBeUndefined()
  })

  it('leaves a toast from elsewhere alone when a start succeeds', async () => {
    mockStartLovedRadio.mockResolvedValue({ tracksAdded: 2 })
    useToastStore().show({ message: 'Removed', variant: 'info' })

    await useSearchPanel().startLovedRadioMode()

    expect(useToastStore().current?.message).toBe('Removed')
  })
})
