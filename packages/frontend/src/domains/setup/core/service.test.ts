import { describe, expect, it } from 'vitest'
import { createSetupConfigUpdate, resolveSetupServer } from './service'

describe('createSetupConfigUpdate', () => {
  it('maps server and player into the config update', () => {
    expect(
      createSetupConfigUpdate({
        host: '192.168.1.10',
        port: 9001,
        playerId: 'aa:bb:cc:dd:ee:ff',
        fanartApiKey: '',
      }),
    ).toStrictEqual({ lmsHost: '192.168.1.10', lmsPort: 9001, playerId: 'aa:bb:cc:dd:ee:ff' })
  })

  it('includes the fanart key only when non-empty', () => {
    expect(
      createSetupConfigUpdate({
        host: 'lms.local',
        port: 9000,
        playerId: 'p1',
        fanartApiKey: 'fanart-key',
      }).fanartApiKey,
    ).toBe('fanart-key')
  })

  it('includes the discogs token when set', () => {
    expect(
      createSetupConfigUpdate({
        host: 'lms.local',
        port: 9000,
        playerId: 'p1',
        fanartApiKey: '',
        discogsToken: 'discogs-token',
      }),
    ).toStrictEqual({
      lmsHost: 'lms.local',
      lmsPort: 9000,
      playerId: 'p1',
      discogsToken: 'discogs-token',
    })
  })

  it('omits the discogs token when empty or absent', () => {
    const withEmpty = createSetupConfigUpdate({
      host: 'lms.local',
      port: 9000,
      playerId: 'p1',
      fanartApiKey: '',
      discogsToken: '',
    })
    const withoutField = createSetupConfigUpdate({
      host: 'lms.local',
      port: 9000,
      playerId: 'p1',
      fanartApiKey: '',
    })

    expect('discogsToken' in withEmpty).toBe(false)
    expect('discogsToken' in withoutField).toBe(false)
  })

  it('includes both keys when both are set', () => {
    expect(
      createSetupConfigUpdate({
        host: 'lms.local',
        port: 9000,
        playerId: 'p1',
        fanartApiKey: 'fanart-key',
        discogsToken: 'discogs-token',
      }),
    ).toStrictEqual({
      lmsHost: 'lms.local',
      lmsPort: 9000,
      playerId: 'p1',
      fanartApiKey: 'fanart-key',
      discogsToken: 'discogs-token',
    })
  })
})

describe('resolveSetupServer', () => {
  it('prefers the selected server over manual input', () => {
    expect(
      resolveSetupServer({
        selectedHost: 'found.local',
        selectedPort: 9002,
        manualHost: 'manual.local',
        manualPort: '9100',
      }),
    ).toStrictEqual({ host: 'found.local', port: 9002 })
  })

  it('falls back to the trimmed manual host and parsed port', () => {
    expect(
      resolveSetupServer({
        selectedHost: '',
        selectedPort: 0,
        manualHost: ' lms.local ',
        manualPort: '9100',
      }),
    ).toStrictEqual({ host: 'lms.local', port: 9100 })
  })

  it('uses the default port for an invalid manual port', () => {
    expect(
      resolveSetupServer({
        selectedHost: '',
        selectedPort: 0,
        manualHost: 'lms.local',
        manualPort: 'abc',
      }),
    ).toStrictEqual({ host: 'lms.local', port: 9000 })
  })

  it('returns null without any host', () => {
    expect(
      resolveSetupServer({
        selectedHost: '',
        selectedPort: 0,
        manualHost: '  ',
        manualPort: '9000',
      }),
    ).toBeNull()
  })
})
