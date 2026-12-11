import { describe, expect, it } from 'vitest'

import { classifySendFailure } from './classifySendFailure'

describe('classifySendFailure', () => {
  it('maps prepare, config, and network failures', () => {
    expect(classifySendFailure(new Error('feedback_draft_not_preparable'))).toBe('error_prepare')
    expect(classifySendFailure('JUDOSPHERE_SUPABASE_URL is not set')).toBe('error_config')
    expect(
      classifySendFailure(
        new Error('supabase_url and anon_key must both be provided or both omitted')
      )
    ).toBe('error_config')
    expect(classifySendFailure(new Error('service_role and GitHub tokens … anon key only'))).toBe(
      'error_config'
    )
    expect(classifySendFailure(new Error('report intake HTTP 401: {"error":"x"}'))).toBe(
      'error_network'
    )
    expect(classifySendFailure(new Error('report intake HTTP 503: down'))).toBe('error_network')
    expect(classifySendFailure(new Error('Connection refused'))).toBe('error_network')
    expect(classifySendFailure(new Error('transport failed'))).toBe('error_network')
    expect(classifySendFailure(new Error('request timed out'))).toBe('error_network')
  })

  it('falls back to generic error for unknown failures', () => {
    expect(classifySendFailure(new Error('db locked'))).toBe('error')
    expect(classifySendFailure(null)).toBe('error')
    expect(classifySendFailure(42)).toBe('error')
  })
})
