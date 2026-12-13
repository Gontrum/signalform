import { describe, it, expect } from 'vitest'
import { createSettingsConfigUpdate } from './service'

const makeInput = (
  overrides: Partial<Parameters<typeof createSettingsConfigUpdate>[0]> = {},
): Parameters<typeof createSettingsConfigUpdate>[0] => ({
  lmsHost: '192.168.1.100',
  lmsPort: '9000',
  lmsMacAddress: '',
  playerId: 'aa:bb:cc:dd:ee:ff',
  language: 'en',
  lastFmApiKey: '',
  lastFmSharedSecret: '',
  fanartApiKey: '',
  discogsToken: '',
  listenBrainzUsername: '',
  listenBrainzToken: '',
  ...overrides,
})

describe('createSettingsConfigUpdate', () => {
  it('sets lmsMacAddress from the input', () => {
    const result = createSettingsConfigUpdate(makeInput({ lmsMacAddress: '00:11:22:33:44:55' }))

    expect(result.lmsMacAddress).toBe('00:11:22:33:44:55')
  })

  it('clears lmsMacAddress via null for an empty input', () => {
    const result = createSettingsConfigUpdate(makeInput({ lmsMacAddress: '' }))

    expect(result.lmsMacAddress).toBeNull()
  })

  it('clears lmsMacAddress via null for a whitespace-only input', () => {
    const result = createSettingsConfigUpdate(makeInput({ lmsMacAddress: '   ' }))

    expect(result.lmsMacAddress).toBeNull()
  })

  it('trims surrounding whitespace from lmsMacAddress', () => {
    const result = createSettingsConfigUpdate(makeInput({ lmsMacAddress: '  00:11:22:33:44:55  ' }))

    expect(result.lmsMacAddress).toBe('00:11:22:33:44:55')
  })

  it('sets discogsToken from the input when non-empty', () => {
    const result = createSettingsConfigUpdate(makeInput({ discogsToken: 'abc123token' }))

    expect(result.discogsToken).toBe('abc123token')
  })

  it('omits discogsToken from the result for an empty input', () => {
    const result = createSettingsConfigUpdate(makeInput({ discogsToken: '' }))

    expect('discogsToken' in result).toBe(false)
  })

  it('sets listenBrainzUsername from the input when non-empty', () => {
    const result = createSettingsConfigUpdate(makeInput({ listenBrainzUsername: 'lb_user' }))

    expect(result.listenBrainzUsername).toBe('lb_user')
  })

  it('trims surrounding whitespace from listenBrainzUsername', () => {
    const result = createSettingsConfigUpdate(makeInput({ listenBrainzUsername: '  lb_user  ' }))

    expect(result.listenBrainzUsername).toBe('lb_user')
  })

  it('omits listenBrainzUsername from the result for an empty or whitespace-only input', () => {
    expect('listenBrainzUsername' in createSettingsConfigUpdate(makeInput())).toBe(false)
    expect(
      'listenBrainzUsername' in
        createSettingsConfigUpdate(makeInput({ listenBrainzUsername: '   ' })),
    ).toBe(false)
  })

  it('sets listenBrainzToken from the input when non-empty', () => {
    const result = createSettingsConfigUpdate(makeInput({ listenBrainzToken: 'lb-token-123' }))

    expect(result.listenBrainzToken).toBe('lb-token-123')
  })

  it('omits listenBrainzToken from the result for an empty input', () => {
    const result = createSettingsConfigUpdate(makeInput({ listenBrainzToken: '' }))

    expect('listenBrainzToken' in result).toBe(false)
  })
})
