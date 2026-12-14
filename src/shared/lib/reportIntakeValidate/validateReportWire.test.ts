import { describe, expect, it } from 'vitest'

import type { JsonObject } from './jsonValue'
import {
  isReportWireBugPayload,
  isReportWireFeatureRequestPayload,
  REPORT_WIRE_CONTRACT_VERSION_CURRENT,
  REPORT_WIRE_CONTRACT_VERSION_MIN,
  REPORT_WIRE_DESCRIPTION_MAX_CHARS,
  REPORT_WIRE_ERROR_CODES,
  REPORT_WIRE_FINGERPRINT_HEX_LENGTH,
  REPORT_WIRE_KINDS,
  REPORT_WIRE_LOG_EXCERPT_MAX_CHARS,
  REPORT_WIRE_TITLE_MAX_CHARS,
  REPORT_WIRE_USER_NOTES_MAX_CHARS
} from './reportWireTypes'
import { validateReportWireBody, validateReportWireMethod } from './validateReportWire'

const VALID_EVENT_ID = '550e8400-e29b-41d4-a716-446655440000'
const VALID_FINGERPRINT = 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988'

function validBugBody(overrides: JsonObject = {}): JsonObject {
  return {
    contract_version: 2,
    event_id: VALID_EVENT_ID,
    fingerprint: VALID_FINGERPRINT,
    occurrence: 2,
    log_excerpt: '{"lines":["boom"]}',
    app_version: '0.0.0',
    ...overrides
  }
}

function validFeatureBody(overrides: JsonObject = {}): JsonObject {
  return {
    contract_version: 2,
    kind: 'feature_request',
    event_id: VALID_EVENT_ID,
    app_version: '0.0.0',
    title: 'Queue on LAN',
    description: 'Staff leave the host; need a read-only queue.',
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
  it('accepts a full valid bug wire payload including user_notes and defaults kind', () => {
    const result = validateReportWireBody(
      validBugBody({ user_notes: '  mat 2 crashed after weigh-in  ' })
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(isReportWireBugPayload(result.payload)).toBe(true)
    expect(result.payload).toEqual({
      kind: 'bug',
      contract_version: 2,
      event_id: VALID_EVENT_ID,
      fingerprint: VALID_FINGERPRINT,
      occurrence: 2,
      log_excerpt: '{"lines":["boom"]}',
      app_version: '0.0.0',
      user_notes: 'mat 2 crashed after weigh-in'
    })
  })

  it('accepts explicit kind=bug', () => {
    const result = validateReportWireBody(validBugBody({ kind: 'bug' }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.kind).toBe('bug')
  })

  it('omits blank or whitespace user_notes and accepts null/undefined', () => {
    expect(validateReportWireBody(validBugBody({ user_notes: '   ' })).ok).toBe(true)
    const blank = validateReportWireBody(validBugBody({ user_notes: '   ' }))
    if (!blank.ok) throw new Error('expected ok')
    expect(blank.payload.user_notes).toBeUndefined()

    const omitted = validateReportWireBody(validBugBody())
    if (!omitted.ok) throw new Error('expected ok')
    expect(omitted.payload.user_notes).toBeUndefined()

    const nulled = validateReportWireBody(validBugBody({ user_notes: null }))
    if (!nulled.ok) throw new Error('expected ok')
    expect(nulled.payload.user_notes).toBeUndefined()
  })

  it('normalizes fingerprint to lowercase and trims identity fields', () => {
    const result = validateReportWireBody(
      validBugBody({
        event_id: ` ${VALID_EVENT_ID} `,
        fingerprint: VALID_FINGERPRINT.toUpperCase(),
        app_version: ' 1.2.3 '
      })
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.event_id).toBe(VALID_EVENT_ID)
    if (!isReportWireBugPayload(result.payload)) throw new Error('expected bug')
    expect(result.payload.fingerprint).toBe(VALID_FINGERPRINT)
    expect(result.payload.app_version).toBe('1.2.3')
  })

  it('allows empty log_excerpt string for bugs', () => {
    const result = validateReportWireBody(validBugBody({ log_excerpt: '' }))
    expect(result.ok).toBe(true)
  })

  it('rejects non-object bodies', () => {
    expect(validateReportWireBody(null)).toEqual({ ok: false, error: 'invalid_body' })
    expect(validateReportWireBody([])).toEqual({ ok: false, error: 'invalid_body' })
    expect(validateReportWireBody('x')).toMatchObject({ ok: false, error: 'invalid_body' })
  })

  it('rejects invalid contract_version', () => {
    expect(validateReportWireBody(validBugBody({ contract_version: 0 }))).toMatchObject({
      ok: false,
      error: 'invalid_contract_version',
      field: 'contract_version'
    })
    expect(validateReportWireBody(validBugBody({ contract_version: 1.5 }))).toMatchObject({
      ok: false,
      error: 'invalid_contract_version'
    })
    expect(validateReportWireBody(validBugBody({ contract_version: '1' }))).toMatchObject({
      ok: false,
      error: 'invalid_contract_version'
    })
  })

  it('rejects invalid event_id', () => {
    expect(validateReportWireBody(validBugBody({ event_id: 'draft-1' }))).toMatchObject({
      ok: false,
      error: 'invalid_event_id',
      field: 'event_id'
    })
    expect(validateReportWireBody(validBugBody({ event_id: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_event_id'
    })
  })

  it('rejects invalid fingerprint shapes for bugs', () => {
    expect(validateReportWireBody(validBugBody({ fingerprint: 'short' }))).toMatchObject({
      ok: false,
      error: 'invalid_fingerprint',
      field: 'fingerprint'
    })
    expect(
      validateReportWireBody(
        validBugBody({ fingerprint: 'g'.repeat(REPORT_WIRE_FINGERPRINT_HEX_LENGTH) })
      )
    ).toMatchObject({ ok: false, error: 'invalid_fingerprint' })
  })

  it('rejects invalid occurrence for bugs', () => {
    expect(validateReportWireBody(validBugBody({ occurrence: 0 }))).toMatchObject({
      ok: false,
      error: 'invalid_occurrence',
      field: 'occurrence'
    })
    expect(validateReportWireBody(validBugBody({ occurrence: 1.2 }))).toMatchObject({
      ok: false,
      error: 'invalid_occurrence'
    })
  })

  it('rejects invalid log_excerpt and app_version for bugs', () => {
    expect(validateReportWireBody(validBugBody({ log_excerpt: { lines: [] } }))).toMatchObject({
      ok: false,
      error: 'invalid_log_excerpt',
      field: 'log_excerpt'
    })
    expect(validateReportWireBody(validBugBody({ app_version: '  ' }))).toMatchObject({
      ok: false,
      error: 'invalid_app_version',
      field: 'app_version'
    })
    expect(validateReportWireBody(validBugBody({ app_version: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_app_version'
    })
  })

  it('rejects non-string user_notes', () => {
    expect(validateReportWireBody(validBugBody({ user_notes: 12 }))).toMatchObject({
      ok: false,
      error: 'invalid_user_notes',
      field: 'user_notes'
    })
  })

  it('rejects oversized free-text and log_excerpt', () => {
    expect(
      validateReportWireBody(
        validBugBody({ user_notes: 'n'.repeat(REPORT_WIRE_USER_NOTES_MAX_CHARS + 1) })
      )
    ).toMatchObject({ ok: false, error: 'invalid_user_notes', field: 'user_notes' })
    expect(
      validateReportWireBody(
        validBugBody({ log_excerpt: 'e'.repeat(REPORT_WIRE_LOG_EXCERPT_MAX_CHARS + 1) })
      )
    ).toMatchObject({ ok: false, error: 'invalid_log_excerpt', field: 'log_excerpt' })
    expect(
      validateReportWireBody(
        validFeatureBody({ title: 't'.repeat(REPORT_WIRE_TITLE_MAX_CHARS + 1) })
      )
    ).toMatchObject({ ok: false, error: 'invalid_title', field: 'title' })
    expect(
      validateReportWireBody(
        validFeatureBody({
          description: 'd'.repeat(REPORT_WIRE_DESCRIPTION_MAX_CHARS + 1)
        })
      )
    ).toMatchObject({ ok: false, error: 'invalid_description', field: 'description' })
    expect(
      validateReportWireBody(
        validFeatureBody({ log_excerpt: 'e'.repeat(REPORT_WIRE_LOG_EXCERPT_MAX_CHARS + 1) })
      )
    ).toMatchObject({ ok: false, error: 'invalid_log_excerpt', field: 'log_excerpt' })
  })

  it('re-scrubs a forged log_excerpt with labeled secrets', () => {
    const result = validateReportWireBody(
      validBugBody({ log_excerpt: '{"token":"hall-secret","lines":["boom"]}' })
    )
    expect(result.ok).toBe(true)
    if (!result.ok || !isReportWireBugPayload(result.payload)) return
    expect(result.payload.log_excerpt).not.toContain('hall-secret')
    expect(result.payload.log_excerpt).toContain('[REDACTED]')
  })

  it('accepts optional report_kind and rejects invalid values', () => {
    const crash = validateReportWireBody(validBugBody({ report_kind: 'crash' }))
    expect(crash.ok).toBe(true)
    if (crash.ok && isReportWireBugPayload(crash.payload)) {
      expect(crash.payload.report_kind).toBe('crash')
    }
    expect(validateReportWireBody(validBugBody({ report_kind: 'nope' }))).toMatchObject({
      ok: false,
      error: 'invalid_report_kind',
      field: 'report_kind'
    })
    expect(validateReportWireBody(validBugBody({ report_kind: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_report_kind',
      field: 'report_kind'
    })
  })

  it('rejects invalid kind values', () => {
    expect(validateReportWireBody(validBugBody({ kind: 'enhancement' }))).toMatchObject({
      ok: false,
      error: 'invalid_kind',
      field: 'kind'
    })
    expect(validateReportWireBody(validBugBody({ kind: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_kind',
      field: 'kind'
    })
  })

  it('accepts feature_request payloads without fingerprint fields', () => {
    const result = validateReportWireBody(
      validFeatureBody({
        user_notes: ' desk note '
      })
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(isReportWireFeatureRequestPayload(result.payload)).toBe(true)
    expect(result.payload).toEqual({
      kind: 'feature_request',
      contract_version: 2,
      event_id: VALID_EVENT_ID,
      app_version: '0.0.0',
      title: 'Queue on LAN',
      description: 'Staff leave the host; need a read-only queue.',
      user_notes: 'desk note'
    })
  })

  it('rejects feature_request missing required text fields', () => {
    expect(validateReportWireBody(validFeatureBody({ title: '  ' }))).toMatchObject({
      ok: false,
      error: 'invalid_title',
      field: 'title'
    })
    expect(validateReportWireBody(validFeatureBody({ description: null }))).toMatchObject({
      ok: false,
      error: 'invalid_description',
      field: 'description'
    })
    expect(validateReportWireBody(validFeatureBody({ description: '' }))).toMatchObject({
      ok: false,
      error: 'invalid_description',
      field: 'description'
    })
  })

  it('rejects feature_request with report_kind or bad optionals', () => {
    expect(validateReportWireBody(validFeatureBody({ report_kind: 'crash' }))).toMatchObject({
      ok: false,
      error: 'invalid_report_kind',
      field: 'report_kind'
    })
    expect(validateReportWireBody(validFeatureBody({ fingerprint: 'short' }))).toMatchObject({
      ok: false,
      error: 'invalid_fingerprint',
      field: 'fingerprint'
    })
    expect(validateReportWireBody(validFeatureBody({ fingerprint: 1 }))).toMatchObject({
      ok: false,
      error: 'invalid_fingerprint',
      field: 'fingerprint'
    })
    expect(validateReportWireBody(validFeatureBody({ occurrence: 0 }))).toMatchObject({
      ok: false,
      error: 'invalid_occurrence',
      field: 'occurrence'
    })
    expect(validateReportWireBody(validFeatureBody({ log_excerpt: { x: 1 } }))).toMatchObject({
      ok: false,
      error: 'invalid_log_excerpt',
      field: 'log_excerpt'
    })
  })

  it('accepts optional fingerprint fields on feature_request when valid', () => {
    const result = validateReportWireBody(
      validFeatureBody({
        fingerprint: ` ${VALID_FINGERPRINT.toUpperCase()} `,
        occurrence: 3,
        log_excerpt: '{}'
      })
    )
    expect(result.ok).toBe(true)
    if (!result.ok || !isReportWireFeatureRequestPayload(result.payload)) return
    expect(result.payload.fingerprint).toBe(VALID_FINGERPRINT)
    expect(result.payload.occurrence).toBe(3)
    expect(result.payload.log_excerpt).toBe('{}')
  })

  it('treats blank optional feature fields as omitted', () => {
    const result = validateReportWireBody(
      validFeatureBody({
        fingerprint: '   ',
        occurrence: null,
        log_excerpt: null
      })
    )
    expect(result.ok).toBe(true)
    if (!result.ok || !isReportWireFeatureRequestPayload(result.payload)) return
    expect(result.payload.fingerprint).toBeUndefined()
    expect(result.payload.occurrence).toBeUndefined()
    expect(result.payload.log_excerpt).toBeUndefined()
    expect(isReportWireBugPayload(result.payload)).toBe(false)
  })

  it('exposes stable constants and error codes', () => {
    expect(REPORT_WIRE_CONTRACT_VERSION_MIN).toBe(1)
    expect(REPORT_WIRE_CONTRACT_VERSION_CURRENT).toBe(2)
    expect(REPORT_WIRE_FINGERPRINT_HEX_LENGTH).toBe(64)
    expect(REPORT_WIRE_KINDS).toEqual(['bug', 'feature_request'])
    expect(REPORT_WIRE_ERROR_CODES).toContain('invalid_json')
    expect(REPORT_WIRE_ERROR_CODES).toContain('invalid_kind')
    expect(REPORT_WIRE_ERROR_CODES).toContain('invalid_title')
    expect(REPORT_WIRE_ERROR_CODES).toContain('invalid_description')
    expect(REPORT_WIRE_ERROR_CODES).toContain('method_not_allowed')
  })
})
