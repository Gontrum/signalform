/* eslint-disable vue/one-component-per-file -- test file with a routed host and an app shell */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref, type Component, type Ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { RouterView, type Router } from 'vue-router'
import { createTestRouter } from '@/test-utils'

type Visit = {
  readonly pane: Ref<HTMLElement | null>
  readonly row: HTMLElement
  readonly isHomeShown: Ref<boolean>
  readonly isContentComplete: Ref<boolean>
}

// The saved position lives in module scope, so each case needs a fresh module.
let useHomeScrollMemory: typeof import('./useHomeScrollMemory').useHomeScrollMemory
let visits: readonly Visit[] = []

const makeHome = (): Component =>
  defineComponent({
    setup() {
      const visit: Visit = {
        pane: ref(document.createElement('div')),
        row: document.createElement('ul'),
        isHomeShown: ref(window.location.search === ''),
        isContentComplete: ref(false),
      }
      useHomeScrollMemory({ ...visit, row: () => visit.row })
      visits = [...visits, visit]
      return (): ReturnType<typeof h> => h('div')
    },
  })

const stub = { template: '<div />' }

const mountApp = async (path = '/'): Promise<Router> => {
  const router = await createTestRouter(
    [
      { path: '/', component: makeHome(), meta: { depth: 1 } },
      { path: '/album/:albumId', component: stub, meta: { depth: 2 } },
      { path: '/library', component: stub, meta: { depth: 1 } },
    ],
    path,
  )
  mount(defineComponent({ setup: () => (): ReturnType<typeof h> => h(RouterView) }), {
    global: { plugins: [router] },
  })
  await flushPromises()
  return router
}

const latestVisit = (): Visit | undefined => visits.at(-1)

const completeContent = async (): Promise<void> => {
  const visit = latestVisit()
  if (visit !== undefined) {
    visit.isContentComplete.value = true
  }
  await flushPromises()
}

const scrollTo = (top: number, left: number): void => {
  latestVisit()?.pane.value?.scrollTo({ top })
  latestVisit()?.row.scrollTo({ left })
}

const positions = (): { readonly top: number | undefined; readonly left: number | undefined } => ({
  top: latestVisit()?.pane.value?.scrollTop,
  left: latestVisit()?.row.scrollLeft,
})

const visitInTurn = async (router: Router, ...paths: readonly string[]): Promise<void> =>
  await paths.reduce(async (previous, path) => {
    await previous
    await router.push(path)
    await flushPromises()
  }, Promise.resolve())

describe('useHomeScrollMemory', () => {
  beforeEach(async () => {
    vi.resetModules()
    visits = []
    ;({ useHomeScrollMemory } = await import('./useHomeScrollMemory'))
  })

  it('brings both positions back from an album, the vertical one with the full content', async () => {
    const router = await mountApp()
    scrollTo(130, 870)

    await visitInTurn(router, '/album/42', '/')
    expect(visits).toHaveLength(2)
    expect(positions()).toEqual({ top: 0, left: 870 })

    await completeContent()
    expect(positions()).toEqual({ top: 130, left: 870 })
  })

  it('spends the positions on a single return', async () => {
    const router = await mountApp()
    scrollTo(130, 870)
    await visitInTurn(router, '/album/42', '/', '/library', '/')
    await completeContent()

    expect(visits).toHaveLength(3)
    expect(positions()).toEqual({ top: 0, left: 0 })
  })

  it.each([
    ['home is left for another tab', ['/library', '/']],
    ['the album is left for another tab', ['/album/42', '/library', '/']],
  ])('starts at the beginning when %s', async (_, paths) => {
    const router = await mountApp()
    scrollTo(130, 870)

    await visitInTurn(router, ...paths)
    await completeContent()

    expect(visits).toHaveLength(2)
    expect(positions()).toEqual({ top: 0, left: 0 })
  })

  it.each([
    [
      'scrolls',
      (visit: Visit): void => {
        visit.pane.value?.dispatchEvent(new Event('scroll'))
      },
    ],
    [
      'types',
      (visit: Visit): void => {
        visit.pane.value?.dispatchEvent(new Event('input'))
      },
    ],
    [
      'searches',
      (visit: Visit): void => {
        visit.isHomeShown.value = false
      },
    ],
  ])('drops the late restore for good once the user %s', async (_, act) => {
    const router = await mountApp()
    scrollTo(130, 870)
    await visitInTurn(router, '/album/42', '/')
    const visit = latestVisit()
    if (visit !== undefined) {
      act(visit)
      await flushPromises()
      visit.isHomeShown.value = true
    }

    await completeContent()

    expect(positions()).toEqual({ top: 0, left: 870 })
  })

  it('leaves a pane that is already scrolled alone', async () => {
    const router = await mountApp()
    scrollTo(130, 870)
    await visitInTurn(router, '/album/42', '/')

    latestVisit()?.pane.value?.scrollTo({ top: 40 })
    await completeContent()

    expect(positions()).toEqual({ top: 40, left: 870 })
  })

  it('does not carry the position of the results over to home', async () => {
    const router = await mountApp('/?q=nova')
    scrollTo(130, 870)

    await visitInTurn(router, '/album/42', '/')
    await completeContent()

    expect(positions()).toEqual({ top: 0, left: 0 })
  })

  it('does not apply the position of home to the results', async () => {
    const router = await mountApp()
    scrollTo(130, 870)

    await visitInTurn(router, '/album/42', '/?q=nova')
    const visit = latestVisit()
    if (visit !== undefined) {
      visit.isHomeShown.value = true
    }
    await completeContent()

    expect(positions()).toEqual({ top: 0, left: 0 })
  })
})
