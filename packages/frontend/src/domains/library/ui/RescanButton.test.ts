import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { setupTestEnv } from '@/test-utils'
import RescanButton from './RescanButton.vue'

const SLOW_SPIN = 'motion-reduce:animate-[spin_1.5s_linear_infinite]'

describe('RescanButton', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  it('turns the icon slowly under reduced motion, only while scanning', async () => {
    const wrapper = mount(RescanButton, { props: { isScanning: false } })
    const hasSlowSpin = (): boolean => wrapper.get('svg').classes().includes(SLOW_SPIN)
    expect(hasSlowSpin()).toBe(false)

    await wrapper.setProps({ isScanning: true })
    expect(hasSlowSpin()).toBe(true)

    await wrapper.setProps({ isScanning: false })
    expect(hasSlowSpin()).toBe(false)
  })
})
