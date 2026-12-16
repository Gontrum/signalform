import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createApp } from 'vue'
import { flushPromises } from '@vue/test-utils'
import type { Router } from 'vue-router'

vi.mock('../domains/search/ui/SearchPanel.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../domains/library/ui/LibraryView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../domains/queue/ui/QueueView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../domains/settings/ui/SettingsView.vue', () => ({ default: { template: '<div />' } }))

const loadPage = async (path: string): Promise<Router> => {
  window.history.pushState({ position: window.history.length }, '', path)
  vi.resetModules()
  const { default: router } = await import('./index')
  const app = createApp({ render: () => null }).use(router)
  app.mount(document.createElement('div'))
  onTestFinished(() => app.unmount())
  await router.isReady()
  await flushPromises()
  return router
}

const back = async (router: Router): Promise<void> => {
  const arrived = new Promise<void>((resolve) => {
    const stop = router.afterEach(() => {
      stop()
      resolve()
    })
  })
  router.back()
  await arrived
  await flushPromises()
}

const address = (): string => window.location.pathname + window.location.search

const CASES = [
  ['/?tag=sacd', '/library?tag=sacd'],
  ['/?tag=sacd&full=true', '/library?tag=sacd'],
  ['/?q=miles&tag=sacd&full=true', '/library?tag=sacd&q=miles'],
  ['/?q=miles%20davis&tag=sacd', '/library?tag=sacd&q=miles+davis'],
  ['/?tag=SACD&q=%20&utm=x', '/library?tag=sacd'],
  ['/?tag=vinyl', '/?tag=vinyl'],
  ['/?tag=vinyl&q=miles&full=true', '/?tag=vinyl&q=miles&full=true'],
  ['/?tag=sacd&tag=hdcd', '/?tag=sacd&tag=hdcd'],
  ['/?q=miles&full=true', '/?q=miles&full=true'],
  ['/tags?q=qsound', '/library?tag=qsound'],
  ['/tags?q=qsound&full=true', '/library?tag=qsound'],
  ['/tags?q=chiptune', '/library'],
  ['/tags', '/library'],
] as const

describe('Router — addresses of the former tag screens', () => {
  beforeEach(() => {
    window.history.pushState({ position: window.history.length }, '', '/settings')
  })

  it.each(CASES)('a page load of %s ends at %s', async (from, to) => {
    const router = await loadPage(from)

    expect(router.currentRoute.value.fullPath).toBe(to)
    expect(address()).toBe(to)
  })

  it.each(CASES)('a navigation within home to %s ends at %s', async (from, to) => {
    const router = await loadPage('/')

    await router.push(from)

    expect(router.currentRoute.value.fullPath).toBe(to)
    expect(address()).toBe(to)
  })

  it.each(['/?tag=sacd&q=miles', '/tags?q=sacd'])(
    'back after a page load of %s returns to the page before it',
    async (path) => {
      const router = await loadPage(path)
      expect(address()).toMatch(/^\/library\?tag=sacd/)

      await back(router)

      expect(address()).toBe('/settings')
    },
  )

  it.each([
    ['/', '/?tag=sacd'],
    ['/?q=jazz&full=true', '/?q=jazz&tag=sacd&full=true'],
    ['/queue', '/?tag=sacd'],
    ['/queue', '/tags?q=sacd'],
  ])('back from the library returns to %s after a push of %s', async (start, path) => {
    const router = await loadPage(start)
    await router.push(path)
    expect(router.currentRoute.value.path).toBe('/library')

    await back(router)

    expect(address()).toBe(start)
  })

  it.each(['/?tag=sacd&full=true', '/?q=miles%20davis&tag=sacd', '/tags?q=sacd'])(
    'going back onto an old entry %s replaces it, so the next back goes past it',
    async (path) => {
      window.history.pushState({ position: window.history.length }, '', path)
      const router = await loadPage('/queue')

      await back(router)
      expect(address()).toMatch(/^\/library\?tag=sacd/)

      await back(router)
      expect(address()).toBe('/settings')
    },
  )
})
