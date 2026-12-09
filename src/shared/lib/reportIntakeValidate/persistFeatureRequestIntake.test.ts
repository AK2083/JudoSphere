import { describe, expect, it } from 'vitest'

import {
  buildFeatureRequestEventInsert,
  featureRequestHostCacheSuccess,
  featureRequestSyntheticFingerprint
} from './persistFeatureRequestIntake'
import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

const PAYLOAD: ReportWireFeatureRequestPayload = {
  kind: 'feature_request',
  contract_version: 2,
  event_id: '550e8400-e29b-41d4-a716-446655440001',
  app_version: '0.0.0',
  title: 'Queue on LAN',
  problem: 'Staff leave the host',
  desired_outcome: 'Read-only queue',
  use_case: 'Weigh-in morning',
  workaround: 'Paper',
  importance: 'event_blocking',
  user_notes: 'desk'
}

describe('featureRequestSyntheticFingerprint', () => {
  it('returns a stable 64-char hex derived from the event id', () => {
    const fp = featureRequestSyntheticFingerprint(PAYLOAD.event_id)
    expect(fp).toHaveLength(64)
    expect(fp).toMatch(/^[0-9a-f]{64}$/)
    expect(fp.startsWith('fe')).toBe(true)
    expect(featureRequestSyntheticFingerprint(PAYLOAD.event_id)).toBe(fp)
  })
})

describe('buildFeatureRequestEventInsert', () => {
  it('maps feature fields without catalog fold keys', () => {
    expect(buildFeatureRequestEventInsert(PAYLOAD)).toEqual({
      event_id: PAYLOAD.event_id,
      intake_kind: 'feature_request',
      fingerprint: featureRequestSyntheticFingerprint(PAYLOAD.event_id),
      occurrence: 1,
      contract_version: 2,
      log_excerpt: '{}',
      app_version: '0.0.0',
      user_notes: 'desk',
      title: 'Queue on LAN',
      problem: 'Staff leave the host',
      desired_outcome: 'Read-only queue',
      use_case: 'Weigh-in morning',
      workaround: 'Paper',
      importance: 'event_blocking',
      remote_ref: null
    })
  })

  it('nulls optional feature fields when omitted', () => {
    const minimal: ReportWireFeatureRequestPayload = {
      kind: 'feature_request',
      contract_version: 2,
      event_id: PAYLOAD.event_id,
      app_version: '1.0.0',
      title: 'T',
      problem: 'P',
      desired_outcome: 'O',
      use_case: 'U'
    }
    const row = buildFeatureRequestEventInsert(minimal)
    expect(row.user_notes).toBeNull()
    expect(row.workaround).toBeNull()
    expect(row.importance).toBeNull()
  })
})

describe('featureRequestHostCacheSuccess', () => {
  it('marks known when a remote_ref is present', () => {
    expect(featureRequestHostCacheSuccess('inserted', PAYLOAD, '42')).toEqual({
      ok: true,
      outcome: 'inserted',
      event_id: PAYLOAD.event_id,
      fingerprint: featureRequestSyntheticFingerprint(PAYLOAD.event_id),
      occurrence_count: 1,
      status: 'known',
      remote_ref: '42'
    })
    expect(featureRequestHostCacheSuccess('idempotent_replay', PAYLOAD, null).status).toBe('new')
  })
})
