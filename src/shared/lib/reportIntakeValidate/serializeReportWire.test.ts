import { describe, expect, it } from 'vitest'

import type { ReportWireBugPayload, ReportWireFeatureRequestPayload } from './reportWireTypes'
import { serializeReportWirePayload, serializeReportWirePayloadJson } from './serializeReportWire'

const BUG: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 2,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 2,
  log_excerpt: '{"lines":["boom"]}',
  app_version: '0.0.0',
  user_notes: 'mat 2',
  report_kind: 'crash'
}

const FEATURE: ReportWireFeatureRequestPayload = {
  kind: 'feature_request',
  contract_version: 2,
  event_id: '550e8400-e29b-41d4-a716-446655440001',
  app_version: '0.0.0',
  title: 'Queue on LAN',
  problem: 'Staff leave the host',
  desired_outcome: 'Read-only queue',
  use_case: 'Weigh-in morning',
  workaround: 'Paper list',
  importance: 'event_blocking'
}

describe('serializeReportWirePayload', () => {
  it('serializes bug payloads with kind and omits unset optionals', () => {
    const wire = serializeReportWirePayload({
      kind: 'bug',
      contract_version: 2,
      event_id: BUG.event_id,
      fingerprint: BUG.fingerprint,
      occurrence: 1,
      log_excerpt: '{}',
      app_version: '1.0.0'
    })
    expect(wire).toEqual({
      contract_version: 2,
      event_id: BUG.event_id,
      app_version: '1.0.0',
      kind: 'bug',
      fingerprint: BUG.fingerprint,
      occurrence: 1,
      log_excerpt: '{}'
    })
    expect(wire).not.toHaveProperty('user_notes')
    expect(wire).not.toHaveProperty('report_kind')
  })

  it('includes bug optionals when set', () => {
    expect(serializeReportWirePayload(BUG)).toMatchObject({
      kind: 'bug',
      user_notes: 'mat 2',
      report_kind: 'crash'
    })
  })

  it('serializes feature-request fields and omits fingerprint by default', () => {
    const wire = serializeReportWirePayload(FEATURE)
    expect(wire.kind).toBe('feature_request')
    expect(wire.title).toBe('Queue on LAN')
    expect(wire.desired_outcome).toBe('Read-only queue')
    expect(wire.importance).toBe('event_blocking')
    expect(wire).not.toHaveProperty('fingerprint')
    expect(wire).not.toHaveProperty('report_kind')
    const json = serializeReportWirePayloadJson(FEATURE)
    expect(json).toContain('"kind":"feature_request"')
    expect(json.toLowerCase()).not.toContain('service_role')
    expect(json.toLowerCase()).not.toContain('github_pat')
  })

  it('omits unset feature-request optionals', () => {
    const wire = serializeReportWirePayload({
      kind: 'feature_request',
      contract_version: 2,
      event_id: FEATURE.event_id,
      app_version: '0.0.0',
      title: 'Title',
      problem: 'Problem',
      desired_outcome: 'Outcome',
      use_case: 'Use case'
    })
    expect(wire).not.toHaveProperty('workaround')
    expect(wire).not.toHaveProperty('importance')
    expect(wire).not.toHaveProperty('user_notes')
  })

  it('includes optional fingerprint fields on feature requests when present', () => {
    const wire = serializeReportWirePayload({
      ...FEATURE,
      fingerprint: BUG.fingerprint,
      occurrence: 1,
      log_excerpt: '{}'
    })
    expect(wire.fingerprint).toBe(BUG.fingerprint)
    expect(wire.occurrence).toBe(1)
    expect(wire.log_excerpt).toBe('{}')
  })
})
