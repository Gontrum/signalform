import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { BUTTON_DANGER_CLASS, BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'
import { setupTestEnv } from '@/test-utils'
import type { UserSummary } from '../core/service'
import UserProfileCard from './UserProfileCard.vue'

const user: UserSummary = {
  id: 'u1',
  name: 'David',
  listenBrainzUsername: 'gontrum',
  hasListenBrainzToken: true,
}

const mountCard = (isSelected = false): VueWrapper =>
  mount(UserProfileCard, {
    props: { user, isSelected, hasMultipleProfiles: true, saved: false },
  })

const sorted = (names: readonly string[]): readonly string[] => [...names].sort()

const sortedTokens = (...classStrings: readonly string[]): readonly string[] =>
  sorted(classStrings.join(' ').split(' '))

const sortedClasses = (wrapper: VueWrapper, testId: string): readonly string[] =>
  sorted(wrapper.get(`[data-testid="${testId}"]`).classes())

const clickDelete = (wrapper: VueWrapper): Promise<void> =>
  wrapper.get('[data-testid="user-delete-button"]').trigger('click')

const filledButtons = (wrapper: VueWrapper): readonly (string | undefined)[] =>
  wrapper
    .findAll('button')
    .filter((element) =>
      element
        .classes()
        .some((name) => ['bg-accent-fill', 'bg-selected', 'bg-neutral-900'].includes(name)),
    )
    .map((element) => element.attributes('data-testid'))

const SECONDARY = sortedTokens(BUTTON_SECONDARY_CLASS, 'shrink-0')
const DANGER = sortedTokens(BUTTON_DANGER_CLASS, 'shrink-0')

describe('UserProfileCard — button styles', () => {
  beforeEach(() => {
    setupTestEnv()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each(['user-save-button', 'this-is-me-button', 'user-lb-token-clear'])(
    'styles %s as a shared secondary button that does not shrink',
    (testId) => {
      expect(sortedClasses(mountCard(), testId)).toEqual(SECONDARY)
    },
  )

  it('turns the delete button red until the confirmation times out', async () => {
    const wrapper = mountCard()
    expect(sortedClasses(wrapper, 'user-delete-button')).toEqual(SECONDARY)

    await clickDelete(wrapper)
    expect(sortedClasses(wrapper, 'user-delete-button')).toEqual(DANGER)

    await vi.advanceTimersByTimeAsync(2999)
    expect(sortedClasses(wrapper, 'user-delete-button')).toEqual(DANGER)

    await vi.advanceTimersByTimeAsync(1)
    expect(sortedClasses(wrapper, 'user-delete-button')).toEqual(SECONDARY)
    expect(wrapper.emitted('delete')).toBeUndefined()
  })

  it('emits delete once on a second click in time and returns to secondary', async () => {
    const wrapper = mountCard()

    await clickDelete(wrapper)
    await vi.advanceTimersByTimeAsync(2999)
    expect(wrapper.emitted('delete')).toBeUndefined()
    await clickDelete(wrapper)

    expect(wrapper.emitted('delete')).toHaveLength(1)
    expect(sortedClasses(wrapper, 'user-delete-button')).toEqual(SECONDARY)
  })

  it.each([false, true])(
    'fills no button in the card, at rest or armed, while selected is %s',
    async (isSelected) => {
      const wrapper = mountCard(isSelected)
      expect(wrapper.findAll('button')).toHaveLength(isSelected ? 3 : 4)
      expect(filledButtons(wrapper)).toEqual([])

      await clickDelete(wrapper)

      expect(filledButtons(wrapper)).toEqual([])
    },
  )

  it('keeps the selection marker a bordered label instead of a button', () => {
    const wrapper = mountCard(true)
    const marker = wrapper.get('[data-testid="this-is-me-marker"]')

    expect(marker.element.tagName).toBe('SPAN')
    expect(marker.classes()).toContain('border-neutral-900')
    expect(wrapper.find('[data-testid="this-is-me-button"]').exists()).toBe(false)
  })
})
