import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ok } from '@signalform/shared'
import { createTestRouter, setupTestEnv } from '@/test-utils'
import SearchPanel from './SearchPanel.vue'

vi.mock('@/platform/api/configApi', () => ({
  getConfig: vi.fn(async () => ok({ personalRadioEnabled: false })),
}))
vi.mock('@/platform/api/searchApi', () => ({
  fetchAutocomplete: vi.fn(),
  fetchFullResults: vi.fn(async () =>
    ok({ tracks: [], albums: [], artists: [], tags: [], query: '', totalResults: 0 }),
  ),
}))
vi.mock('@/platform/api/tagsApi', () => ({
  getTagAlbumsPage: vi.fn(async () => ok({ albums: [], hasMore: false, totalCandidates: 0 })),
}))
vi.mock('@/platform/api/genreRadioApi', () => ({
  searchTags: vi.fn(async () => []),
  startGenreRadio: vi.fn(),
}))

const stubPointer = (coarse: boolean): void => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(pointer: coarse)' && coarse,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

const mountPanel = async (): Promise<VueWrapper> => {
  const router = await createTestRouter(
    [{ path: '/', component: { template: '<div />' } }],
    '/?q=miles&tag=sacd&full=true',
  )
  const wrapper = mount(SearchPanel, {
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

const pressChip = async (wrapper: VueWrapper, tagId: string): Promise<void> => {
  const chip = wrapper.get<HTMLButtonElement>(`[data-testid="tag-chip-${tagId}"]`)
  chip.element.focus()
  await chip.trigger('click')
  await flushPromises()
}

const focusedTestId = (): string | null | undefined =>
  document.activeElement?.getAttribute('data-testid')

enableAutoUnmount(afterEach)

describe('SearchPanel — focus when the chip row goes away', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it('moves to the search input with a fine pointer', async () => {
    stubPointer(false)
    const wrapper = await mountPanel()

    await pressChip(wrapper, 'sacd')

    expect(wrapper.find('[data-testid="tag-chip-row"]').exists()).toBe(false)
    expect(focusedTestId()).toBe('search-input')
  })

  it('leaves the search input alone with a coarse pointer', async () => {
    stubPointer(true)
    const wrapper = await mountPanel()

    await pressChip(wrapper, 'sacd')

    expect(wrapper.find('[data-testid="tag-chip-row"]').exists()).toBe(false)
    expect(focusedTestId()).not.toBe('search-input')
  })

  it('stays on the chip when switching between two tags', async () => {
    stubPointer(false)
    const wrapper = await mountPanel()

    await pressChip(wrapper, 'qsound')

    expect(wrapper.get('[data-testid="tag-chip-qsound"]').attributes('aria-pressed')).toBe('true')
    expect(focusedTestId()).toBe('tag-chip-qsound')
  })

  it('leaves focus that was outside the chip row where it is', async () => {
    stubPointer(false)
    const wrapper = await mountPanel()
    const clear = wrapper.get<HTMLButtonElement>('[data-testid="back-button"]').element
    clear.focus()

    await wrapper.get('[data-testid="tag-chip-sacd"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="tag-chip-row"]').exists()).toBe(false)
    expect(document.activeElement).toBe(clear)
  })
})
