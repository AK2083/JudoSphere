import { describe, expect, it } from 'vitest'

import {
  buildFingerprintAggregateUpsert,
  buildReportIntakeEventInsert,
  foldOccurrenceCount
} from './persistReportIntake'
import type { ReportWireBugPayload } from './reportWireTypes'

const PAYLOAD: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 2,
  log_excerpt: '{"lines":["boom"]}',
  app_version: '0.0.0',
  user_notes: 'mat 2'
}

describe('foldOccurrenceCount', () => {
  it('starts from the incoming value when no catalog row exists', () => {
    expect(foldOccurrenceCount(null, 2)).toBe(2)
    expect(foldOccurrenceCount(undefined, 3)).toBe(3)
  })

  it('adds the incoming occurrence onto the existing count', () => {
    expect(foldOccurrenceCount(5, 2)).toBe(7)
    expect(foldOccurrenceCount(0, 1)).toBe(1)
  })
})

describe('buildReportIntakeEventInsert', () => {
  it('maps wire fields and nulls omitted notes', () => {
    expect(buildReportIntakeEventInsert(PAYLOAD)).toEqual({
      event_id: PAYLOAD.event_id,
      intake_kind: 'bug',
      fingerprint: PAYLOAD.fingerprint,
      occurrence: 2,
      contract_version: 1,
      log_excerpt: '{"lines":["boom"]}',
      app_version: '0.0.0',
      user_notes: 'mat 2'
    })

    const withoutNotes = { ...PAYLOAD }
    delete withoutNotes.user_notes
    expect(buildReportIntakeEventInsert(withoutNotes).user_notes).toBeNull()
  })

  it('re-scrubs labeled secrets in a forged log_excerpt', () => {
    const row = buildReportIntakeEventInsert({
      ...PAYLOAD,
      log_excerpt: '{"token":"hall-secret"}',
      user_notes: 'email=ada@club.test'
    })
    expect(row.log_excerpt).not.toContain('hall-secret')
    expect(row.user_notes).not.toContain('ada@club.test')
  })
})

describe('buildFingerprintAggregateUpsert', () => {
  it('creates a new catalog row with status new', () => {
    expect(buildFingerprintAggregateUpsert(PAYLOAD, null)).toEqual({
      fingerprint: PAYLOAD.fingerprint,
      occurrence_count: 2,
      status: 'new',
      remote_ref: null
    })
  })

  it('folds counts and preserves status / remote_ref', () => {
    expect(
      buildFingerprintAggregateUpsert(PAYLOAD, {
        occurrence_count: 4,
        status: 'known',
        remote_ref: '135'
      })
    ).toEqual({
      fingerprint: PAYLOAD.fingerprint,
      occurrence_count: 6,
      status: 'known',
      remote_ref: '135'
    })
  })
})
