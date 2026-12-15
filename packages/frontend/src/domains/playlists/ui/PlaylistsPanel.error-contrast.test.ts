import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { err } from '@signalform/shared'
import { getConfig } from '@/platform/api/configApi'
import { listPlaylists } from '@/platform/api/playlistsApi'
import { listTidalPlaylists } from '@/platform/api/tidalPlaylistsApi'
import { setupTestEnv } from '@/test-utils'
import PlaylistsPanel from './PlaylistsPanel.vue'

vi.mock('@/platform/api/configApi', () => ({ getConfig: vi.fn() }))

vi.mock('@/platform/api/playlistsApi', () => ({
  deletePlaylist: vi.fn(),
  getPlaylistTracks: vi.fn(),
  listPlaylists: vi.fn(),
  loadPlaylist: vi.fn(),
  removePlaylistTrack: vi.fn(),
  renamePlaylist: vi.fn(),
  savePlaylist: vi.fn(),
}))

vi.mock('@/platform/api/tidalPlaylistsApi', () => ({
  getTidalPlaylistTracks: vi.fn(),
  listTidalPlaylists: vi.fn(),
  playTidalPlaylist: vi.fn(),
}))

describe('PlaylistsPanel — error text contrast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupTestEnv()
    vi.mocked(getConfig).mockResolvedValue(err({ type: 'NETWORK_ERROR', message: 'offline' }))
    vi.mocked(listPlaylists).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(listTidalPlaylists).mockRejectedValue(new TypeError('Failed to fetch'))
  })

  it.each(['playlists-error', 'tidal-playlists-error'])(
    'shows %s in the dark error colour',
    async (testId) => {
      const wrapper = mount(PlaylistsPanel)
      await flushPromises()

      const classes = wrapper.get(`[data-testid="${testId}"]`).classes()
      expect(classes).toContain('text-error-content')
      expect(classes).not.toContain('text-error')
    },
  )
})
