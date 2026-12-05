import { describe, expect, it } from 'vitest'

import { buildHostCacheStatus } from './buildHostCacheStatus'

describe('buildHostCacheStatus', () => {
  it('maps persist success into host-cache fields', () => {
    expect(
      buildHostCacheStatus({
        ok: true,
        outcome: 'inserted',
        event_id: '550e8400-e29b-41d4-a716-446655440000',
        fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
        occurrence_count: 4,
        status: 'known',
        remote_ref: '135'
      })
    ).toEqual({
      ok: true,
      outcome: 'inserted',
      event_id: '550e8400-e29b-41d4-a716-446655440000',
      fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
      occurrence_count: 4,
      status: 'known',
      remote_ref: '135'
    })
  })

  it('keeps null remote_ref for new fingerprints', () => {
    const body = buildHostCacheStatus({
      ok: true,
      outcome: 'idempotent_replay',
      event_id: '550e8400-e29b-41d4-a716-446655440000',
      fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
      occurrence_count: 1,
      status: 'new',
      remote_ref: null
    })
    expect(body.remote_ref).toBeNull()
    expect(body.status).toBe('new')
  })
})
