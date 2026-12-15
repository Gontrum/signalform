/* eslint-disable vue/one-component-per-file -- test file with a nav consumer and an app shell */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { Router } from 'vue-router'
import { createTestRouter, setupTestEnv } from '@/test-utils'

let useActiveNav: typeof import('./useActiveNav').useActiveNav

const createRouter = async (initialPath: string): Promise<Router> => {
  return createTestRouter(
    [
      { path: '/', component: { template: '<div />' } },
      { path: '/library', component: { template: '<div />' } },
      { path: '/library/artist/1', component: { template: '<div />' } },
      { path: '/queue', component: { template: '<div />' } },
      { path: '/settings', component: { template: '<div />' } },
      { path: '/settings/profile', component: { template: '<div />' } },
      { path: '/album/:albumId', component: { template: '<div />' } },
      { path: '/artist/unified', component: { template: '<div />' } },
      { path: '/playlists', component: { template: '<div />' } },
      { path: '/now-playing', component: { template: '<div />' } },
      { path: '/unknown/path', component: { template: '<div />' } },
    ],
    initialPath,
  )
}

const Harness = defineComponent({
  setup() {
    return useActiveNav()
  },
  template: `<div
    data-testid="nav"
    :data-search="String(isSearch)"
    :data-library="String(isLibrary)"
    :data-queue="String(isQueue)"
    :data-settings="String(isSettings)"
  />`,
})

// Hides only the consumer: unmounting the whole app would reset vue-router's current route.
const Shell = defineComponent({
  components: { Harness },
  template: `<main><Harness v-if="$route.path !== '/now-playing'" /></main>`,
})

interface Flags {
  readonly search: string | undefined
  readonly library: string | undefined
  readonly queue: string | undefined
  readonly settings: string | undefined
}

interface MountedNav {
  readonly wrapper: VueWrapper
  readonly navigate: (path: string) => Promise<void>
}

const mountNav = async (initialPath: string): Promise<MountedNav> => {
  const router = await createRouter(initialPath)
  const wrapper = mount(Shell, { global: { plugins: [router] } })
  const navigate = async (path: string): Promise<void> => {
    await router.push(path)
    await flushPromises()
  }
  return { wrapper, navigate }
}

const flagsOf = (wrapper: VueWrapper): Flags => {
  const root = wrapper.find('[data-testid="nav"]')
  return {
    search: root.attributes('data-search'),
    library: root.attributes('data-library'),
    queue: root.attributes('data-queue'),
    settings: root.attributes('data-settings'),
  }
}

const readFlags = async (initialPath: string): Promise<Flags> => {
  const { wrapper } = await mountNav(initialPath)
  return flagsOf(wrapper)
}

const onlyActive = (active: keyof Flags): Flags => ({
  search: String(active === 'search'),
  library: String(active === 'library'),
  queue: String(active === 'queue'),
  settings: String(active === 'settings'),
})

beforeEach(async () => {
  setupTestEnv()
  // The remembered tab lives in module scope, so each case needs a fresh copy.
  vi.resetModules()
  ;({ useActiveNav } = await import('./useActiveNav'))
})

describe('useActiveNav', () => {
  it('marks search active on the root path', async () => {
    const flags = await readFlags('/')
    expect(flags).toEqual({
      search: 'true',
      library: 'false',
      queue: 'false',
      settings: 'false',
    })
  })

  it('marks library active on /library', async () => {
    const flags = await readFlags('/library')
    expect(flags).toEqual({
      search: 'false',
      library: 'true',
      queue: 'false',
      settings: 'false',
    })
  })

  it('keeps library active on nested library paths', async () => {
    const flags = await readFlags('/library/artist/1')
    expect(flags.library).toBe('true')
    expect(flags.search).toBe('false')
  })

  it('marks queue active on /queue', async () => {
    const flags = await readFlags('/queue')
    expect(flags).toEqual({
      search: 'false',
      library: 'false',
      queue: 'true',
      settings: 'false',
    })
  })

  it('marks settings active on /settings', async () => {
    const flags = await readFlags('/settings')
    expect(flags).toEqual({
      search: 'false',
      library: 'false',
      queue: 'false',
      settings: 'true',
    })
  })

  it('keeps settings active on nested settings paths', async () => {
    const flags = await readFlags('/settings/profile')
    expect(flags.settings).toBe('true')
    expect(flags.search).toBe('false')
  })

  it('falls back to search for unknown paths', async () => {
    const flags = await readFlags('/unknown/path')
    expect(flags).toEqual({
      search: 'true',
      library: 'false',
      queue: 'false',
      settings: 'false',
    })
  })

  it('starts on search when the app opens on a detail route', async () => {
    expect(await readFlags('/album/1')).toEqual(onlyActive('search'))
  })

  it('keeps library active on an album opened from the library', async () => {
    const { wrapper, navigate } = await mountNav('/library')
    await navigate('/album/1')
    expect(flagsOf(wrapper)).toEqual(onlyActive('library'))
  })

  it('keeps queue active on the playlists screen opened from the queue', async () => {
    const { wrapper, navigate } = await mountNav('/queue')
    await navigate('/playlists')
    expect(flagsOf(wrapper)).toEqual(onlyActive('queue'))
  })

  it('switches to settings when its tab is chosen on an album', async () => {
    const { wrapper, navigate } = await mountNav('/library')
    await navigate('/album/1')
    await navigate('/settings')
    expect(flagsOf(wrapper)).toEqual(onlyActive('settings'))
  })

  it('switches to search when leaving an album from the library for the root path', async () => {
    const { wrapper, navigate } = await mountNav('/library')
    await navigate('/album/1')
    await navigate('/')
    expect(flagsOf(wrapper)).toEqual(onlyActive('search'))
  })

  it('remembers the tab while no nav bar is mounted', async () => {
    const { wrapper, navigate } = await mountNav('/library')
    await navigate('/now-playing')
    expect(wrapper.find('[data-testid="nav"]').exists()).toBe(false)

    await navigate('/artist/unified')
    expect(flagsOf(wrapper)).toEqual(onlyActive('library'))
  })
})
