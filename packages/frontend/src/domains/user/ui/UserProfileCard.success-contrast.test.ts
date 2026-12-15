import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { setupTestEnv } from '@/test-utils'
import type { UserSummary } from '../core/service'
import UserProfileCard from './UserProfileCard.vue'

const user: UserSummary = {
  id: 'user-ada',
  name: 'Ada',
  listenBrainzUsername: 'ada_lb',
  hasListenBrainzToken: true,
}

describe('UserProfileCard — success text contrast', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it.each(['user-lb-token-set', 'user-saved'])('shows %s in the dark success colour', (testId) => {
    const wrapper = mount(UserProfileCard, {
      props: { user, isSelected: false, hasMultipleProfiles: false, saved: true },
    })

    const classes = wrapper.get(`[data-testid="${testId}"]`).classes()
    expect(classes).toContain('text-success-content')
    expect(classes).not.toContain('text-success')
  })
})
