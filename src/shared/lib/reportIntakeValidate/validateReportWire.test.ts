import { describe, expect, it } from 'vitest'

import type { JsonObject } from './jsonValue'
import {
  REPORT_WIRE_CONTRACT_VERSION_MIN,
  REPORT_WIRE_ERROR_CODES,
  REPORT_WIRE_FINGERPRINT_HEX_LENGTH
} from './reportWireTypes'
import { validateReportWireBody, validateReportWireMethod } from './validateReportWire'

const VALID_EVENT_ID = '550e8400-e29b-41d4-a716-446655440000'
const VALID_FINGERPRINT = 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988'

function validBody(overrides: JsonObject = {}): JsonObject {
  return {
    contract_version: 1,
    event_id: VALID_EVENT_ID,
    fingerprint: VALID_FINGERPRINT,
    occurrence: 2,
    log_excerpt: '{"lines":["boom"]}',
    app_version: '0.0.0',
    ...overrides
  }
}

describe('validateReportWireMethod', () => {
  it('accepts POST (any case)', () => {
    expect(validateReportWireMethod('POST')).toBeNull()
    expect(validateReportWireMethod('post')).toBeNull()
  })

  it('rejects non-POST methods', () => {
    expect(validateReportWireMethod('GET')).toEqual({
      ok: false,
      error: 'method_not_allowed'
    })
    expect(validateReportWireMethod('PUT')?.error).toBe('method_not_allowed')
  })
})

describe('validateReportWireBody', () => {
  it('accepts a full valid wire payload including user_notes', () => {
    const result = validateReportWireBody(
      validBody({ user_notes: '  mat 2 crashed after weigh-in  ' })
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload).toEqual({
      contract_version: 1,
      event_id: VALID_EVENT_ID,
      fingerprint: VALID_FINGERPRINT,
      occurrence: 2,
      log_excerpt: '{"lines":["boom"]}',
      app_version: '0.0.0',
      user_notes: 'mat 2 crashed after weigh-in'
    })
  })

  it('omits blank or whitespace user_notes and accepts null/undefined', () => {
    expect(validateReportWireBody(validBody({ user_notes: '   ' })).ok).toBe(true)
    const blank = validateReportWireBody(validBody({ user_notes: '   ' }))
    if (!blank.ok) throw new Error('expected ok')
    expect(blank.payload.user_notes).toBeUndefined()

    const omitted = validateReportWireBody(validBody())
    if (!omitted.ok) throw new Error('expected ok')
    expect(omitted.payload.user_notes).toBeUndefined()

    const nulled = validateReportWireBody(validBody({ user_notes: null }))
    if (!nulled.ok) throw new Error('expected ok')
    expect(nulled.payload.user_notes).toBeUndefined()
  })

  it('normalizes fingerprint to lowercase and trims identity fields', () => {
    const result = validateReportWireBody(
      validBody({
        event_id: ` ${VALID_EVENT_ID} `,
        fingerprint: VALID_FINGERPRINT.toUpperCase(),
        app_version: ' 1.2.3 '
      })
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.event_id).toBe(VALID_EVENT_ID)
    expect(result.payload.fingerprint).toBe(VALID_FINGERPRINT)
    expect(result.payload.app_version).toBe('1.2.3')
  })

  it('allows empty log_excerpt string', () => {
    const result = validateReportWireBody(validBody({ log_excerpt: '' }))
    expect(result.ok).toBe(true)
  })

  it('rejects non-object bodies', () => {
    expect(validateReportWireBody(null)).toEqual({ ok: false, error: 'invalid_body' })
    expect(validateReportWireBody([])).toEqual({ ok: false, error: 'invalid_body' })
    expect(validateReportWireBody('x')).toMatchObject({ ok: false, error: 'invalid_body' })
  })

  it('rejects invalid contract_version', () => {
    expect(validateReportWireBody(validBody({ contract_version: 0 }))).toMatchObject({
      ok: false,
      error: 'invalid_contract_version',
      field: 'contract_version'
    })
    expect(validateReportWireBody(validBody({ contract_version: 1.5 }))).toMatchObject({
      ok: false,
      error: 'invalid_contract_version'
    })
    expect(validateReportWireBody(validBody({ contract_version: '1' }))).toMatchObject({
      ok: false,
      error: 'invalid_contract_version'
    })
  })

  it('rejects invalid event_id', () => {
    expect(validateReportWireBody(validBody({ event_id: 'draft-1' }))).toMatchObject({
      ok: false,
      error: 'invalid_event_id',
      field: 'event_id'
    })
    expect(validateReportWireBody(validBody({ event_id: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_event_id'
    })
  })

  it('rejects invalid fingerprint shapes', () => {
    expect(validateReportWireBody(validBody({ fingerprint: 'short' }))).toMatchObject({
      ok: false,
      error: 'invalid_fingerprint',
      field: 'fingerprint'
    })
    expect(
      validateReportWireBody(
        validBody({ fingerprint: 'g'.repeat(REPORT_WIRE_FINGERPRINT_HEX_LENGTH) })
      )
    ).toMatchObject({ ok: false, error: 'invalid_fingerprint' })
  })

  it('rejects invalid occurrence', () => {
    expect(validateReportWireBody(validBody({ occurrence: 0 }))).toMatchObject({
      ok: false,
      error: 'invalid_occurrence',
      field: 'occurrence'
    })
    expect(validateReportWireBody(validBody({ occurrence: 1.2 }))).toMatchObject({
      ok: false,
      error: 'invalid_occurrence'
    })
  })

  it('rejects invalid log_excerpt and app_version', () => {
    expect(validateReportWireBody(validBody({ log_excerpt: { lines: [] } }))).toMatchObject({
      ok: false,
      error: 'invalid_log_excerpt',
      field: 'log_excerpt'
    })
    expect(validateReportWireBody(validBody({ app_version: '  ' }))).toMatchObject({
      ok: false,
      error: 'invalid_app_version',
      field: 'app_version'
    })
    expect(validateReportWireBody(validBody({ app_version: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_app_version',
      field: 'app_version'
    })
  })

  it('rejects non-string user_notes', () => {
    expect(validateReportWireBody(validBody({ user_notes: 12 }))).toMatchObject({
      ok: false,
      error: 'invalid_user_notes',
      field: 'user_notes'
    })
  })

  it('accepts optional report_kind and rejects invalid values', () => {
    const crash = validateReportWireBody(validBody({ report_kind: 'crash' }))
    expect(crash.ok).toBe(true)
    if (crash.ok) {
      expect(crash.payload.report_kind).toBe('crash')
    }
    expect(validateReportWireBody(validBody({ report_kind: 'nope' }))).toMatchObject({
      ok: false,
      error: 'invalid_report_kind',
      field: 'report_kind'
    })
    expect(validateReportWireBody(validBody({ report_kind: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_report_kind',
      field: 'report_kind'
    })
  })

  it('exposes stable constants and error codes', () => {
    expect(REPORT_WIRE_CONTRACT_VERSION_MIN).toBe(1)
    expect(REPORT_WIRE_FINGERPRINT_HEX_LENGTH).toBe(64)
    expect(REPORT_WIRE_ERROR_CODES).toContain('invalid_json')
    expect(REPORT_WIRE_ERROR_CODES).toContain('method_not_allowed')
  })
})
