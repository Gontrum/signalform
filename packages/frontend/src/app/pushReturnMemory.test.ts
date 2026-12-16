/* eslint-disable vue/one-component-per-file -- test file with routed hosts and an app shell */
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref, type Component } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { RouterView, type Router } from 'vue-router'
import { createTestRouter } from '@/test-utils'
import { createPushReturnMemory } from './pushReturnMemory'

type Screen = {
  readonly component: Component
  readonly returned: () => readonly (string | undefined)[]
}

const makeScreen = (position: string | undefined): Screen => {
  const usePushReturnMemory = createPushReturnMemory<string>()
  const returned = ref<readonly (string | undefined)[]>([])

  return {
    component: defineComponent({
      setup() {
        returned.value = [...returned.value, usePushReturnMemory(() => position)]
        return (): ReturnType<typeof h> => h('div')
      },
    }),
    returned: () => returned.value,
  }
}

const mountApp = async (home: Screen, queue: Screen): Promise<Router> => {
  const stub = { template: '<div />' }
  const router = await createTestRouter(
    [
      { path: '/', component: home.component, meta: { depth: 1 } },
      { path: '/queue', component: queue.component, meta: { depth: 1 } },
      { path: '/album', component: stub, meta: { depth: 2 } },
    ],
    '/',
  )
  mount(defineComponent({ setup: () => (): ReturnType<typeof h> => h(RouterView) }), {
    global: { plugins: [router] },
  })
  await flushPromises()
  return router
}

const visitInTurn = async (router: Router, ...paths: readonly string[]): Promise<void> =>
  await paths.reduce(async (previous, path) => {
    await previous
    await router.push(path)
    await flushPromises()
  }, Promise.resolve())

describe('createPushReturnMemory', () => {
  it('keeps two memories on one router apart', async () => {
    const home = makeScreen('home position')
    const queue = makeScreen('queue position')
    const router = await mountApp(home, queue)

    await visitInTurn(router, '/album', '/', '/queue', '/album', '/queue')

    expect(home.returned()).toEqual([undefined, 'home position'])
    expect(queue.returned()).toEqual([undefined, 'queue position'])
  })

  it('drops the position of one screen when the other one is reached', async () => {
    const home = makeScreen('home position')
    const queue = makeScreen('queue position')
    const router = await mountApp(home, queue)

    await visitInTurn(router, '/album', '/queue', '/album', '/', '/queue')

    expect(home.returned()).toEqual([undefined, undefined])
    expect(queue.returned()).toEqual([undefined, undefined])
  })

  it('saves nothing when the screen has no position to give', async () => {
    const home = makeScreen(undefined)
    const router = await mountApp(home, makeScreen('queue position'))

    await visitInTurn(router, '/album', '/')

    expect(home.returned()).toEqual([undefined, undefined])
  })
})
