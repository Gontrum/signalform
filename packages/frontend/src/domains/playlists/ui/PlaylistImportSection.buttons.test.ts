import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import { BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import { setupTestEnv } from '@/test-utils'

const isImportingRef = ref(false)

vi.mock('../shell/usePlaylistImport', () => ({
  usePlaylistImport: vi.fn(() => ({
    isImporting: isImportingRef,
    result: ref(undefined),
    errorKind: ref(undefined),
    submitText: vi.fn(),
    submitDiscovery: vi.fn(),
  })),
}))

import PlaylistImportSection from './PlaylistImportSection.vue'

const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

describe('PlaylistImportSection — button styles', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.clearAllMocks()
    isImportingRef.value = false
  })

  it('styles the submit button as a shared secondary button, disabled, enabled and running', async () => {
    const wrapper = mount(PlaylistImportSection)
    await wrapper.get('[data-testid="playlist-import-toggle"]').trigger('click')
    const submit = wrapper.get('[data-testid="playlist-import-submit"]')
    const expected = sorted(`${BUTTON_SECONDARY_CLASS} mt-3 w-full`.split(' '))

    expect(submit.attributes('disabled')).toBeDefined()
    expect(sorted(submit.classes())).toEqual(expected)

    await wrapper.get('[data-testid="playlist-import-text"]').setValue('U2 - Bad')
    expect(submit.attributes('disabled')).toBeUndefined()
    expect(sorted(submit.classes())).toEqual(expected)

    isImportingRef.value = true
    await wrapper.vm.$nextTick()
    expect(submit.attributes('disabled')).toBeDefined()
    expect(sorted(submit.classes())).toEqual(expected)
  })
})
