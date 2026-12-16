import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import LoadingArea from './LoadingArea.vue'
import { setupTestEnv } from '@/test-utils'

describe('LoadingArea', () => {
  it.each([
    ['en', 'Loading…'],
    ['de', 'Wird geladen…'],
  ] as const)('announces itself once in %s and hides its shapes', (language, text) => {
    setupTestEnv().setLanguage(language)
    const wrapper = mount(LoadingArea, {
      attrs: { 'data-testid': 'area' },
      slots: { default: '<i data-testid="shape" />' },
    })

    expect(wrapper.attributes('data-testid')).toBe('area')
    expect(wrapper.findAll('[role="status"]').map((status) => status.text())).toEqual([text])
    expect(wrapper.get('[role="status"]').classes()).toContain('sr-only')
    expect(wrapper.get('[role="status"]').element.closest('[aria-hidden]')).toBeNull()
    expect(wrapper.get('[data-testid="shape"]').element.closest('[aria-hidden="true"]')).not.toBe(
      null,
    )
  })
})
