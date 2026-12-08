/**
 * Pure wire-payload validation for report intake (Feature #136 / Task #150).
 * Edge Function mirrors these rules in `supabase/functions/report-intake/validate.ts`.
 * No database writes — reject paths must stay side-effect free.
 */

import { parseOptionalReportKind } from './gitHubIssueSeverity'
import type { JsonObject, JsonValue } from './jsonValue'
import {
  REPORT_WIRE_CONTRACT_VERSION_MIN,
  REPORT_WIRE_FINGERPRINT_HEX_LENGTH,
  type ReportWireErrorCode,
  type ReportWireOptionalNotesResult,
  type ReportWirePayload,
  type ReportWireRequiredField,
  type ReportWireValidationFailure,
  type ReportWireValidationResult
} from './reportWireTypes'

/** Field rule for one required wire key (table-driven validate). */
type ReportWireFieldRule<K extends ReportWireRequiredField> = {
  field: K
  error: ReportWireErrorCode
  parse: (raw: JsonValue | undefined) => ReportWirePayload[K] | undefined
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const FINGERPRINT_RE = new RegExp(`^[0-9a-f]{${REPORT_WIRE_FINGERPRINT_HEX_LENGTH}}$`, 'i')

function isPlainObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteInteger(value: JsonValue | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value)
}

function fail(error: ReportWireErrorCode, field?: string): ReportWireValidationFailure {
  return field === undefined ? { ok: false, error } : { ok: false, error, field }
}

function parseMinInt(raw: JsonValue | undefined, min: number): number | undefined {
  return isFiniteInteger(raw) && raw >= min ? raw : undefined
}

function parseMatchingString(
  raw: JsonValue | undefined,
  pattern: RegExp,
  map: (trimmed: string) => string = (value) => value
): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  return pattern.test(trimmed) ? map(trimmed) : undefined
}

function parseNonEmptyString(raw: JsonValue | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  return trimmed === '' ? undefined : trimmed
}

const REQUIRED_FIELD_RULES: {
  [K in ReportWireRequiredField]: ReportWireFieldRule<K>
}[ReportWireRequiredField][] = [
  {
    field: 'contract_version',
    error: 'invalid_contract_version',
    parse: (raw) => parseMinInt(raw, REPORT_WIRE_CONTRACT_VERSION_MIN)
  },
  {
    field: 'event_id',
    error: 'invalid_event_id',
    parse: (raw) => parseMatchingString(raw, UUID_RE)
  },
  {
    field: 'fingerprint',
    error: 'invalid_fingerprint',
    parse: (raw) => parseMatchingString(raw, FINGERPRINT_RE, (value) => value.toLowerCase())
  },
  {
    field: 'occurrence',
    error: 'invalid_occurrence',
    parse: (raw) => parseMinInt(raw, 1)
  },
  {
    field: 'log_excerpt',
    error: 'invalid_log_excerpt',
    parse: (raw) => (typeof raw === 'string' ? raw : undefined)
  },
  {
    field: 'app_version',
    error: 'invalid_app_version',
    parse: parseNonEmptyString
  }
]

function parseOptionalUserNotes(raw: JsonValue | undefined): ReportWireOptionalNotesResult {
  if (raw === undefined || raw === null) return { ok: true }
  if (typeof raw !== 'string') return fail('invalid_user_notes', 'user_notes')
  const trimmed = raw.trim()
  return trimmed === '' ? { ok: true } : { ok: true, value: trimmed }
}

/**
 * Validates a parsed JSON body against the published upload contract.
 * Does not perform I/O or database writes.
 *
 * @param body - Parsed JSON value (`request.json()` / `JSON.parse` cast to {@link JsonValue})
 * @returns Success with normalized payload, or a 4xx error code without side effects
 */
export function validateReportWireBody(body: JsonValue): ReportWireValidationResult {
  if (!isPlainObject(body)) {
    return fail('invalid_body')
  }

  const payload = {} as ReportWirePayload
  for (const rule of REQUIRED_FIELD_RULES) {
    const value = rule.parse(body[rule.field])
    if (value === undefined) {
      return fail(rule.error, rule.field)
    }
    Object.assign(payload, { [rule.field]: value })
  }

  const notes = parseOptionalUserNotes(body.user_notes)
  if (!notes.ok) return notes
  if (notes.value !== undefined) {
    payload.user_notes = notes.value
  }

  const rawKind = body.report_kind
  if (rawKind !== undefined && rawKind !== null && typeof rawKind !== 'string') {
    return fail('invalid_report_kind', 'report_kind')
  }
  const kind = parseOptionalReportKind(typeof rawKind === 'string' ? rawKind : undefined)
  if (kind === null) {
    return fail('invalid_report_kind', 'report_kind')
  }
  if (kind !== undefined) {
    payload.report_kind = kind
  }

  return { ok: true, payload }
}

/**
 * Rejects non-POST HTTP methods for the intake gateway.
 *
 * @param method - HTTP method from the incoming request
 * @returns Failure when the method is not POST; otherwise null
 */
export function validateReportWireMethod(method: string): ReportWireValidationFailure | null {
  if (method.toUpperCase() !== 'POST') {
    return fail('method_not_allowed')
  }
  return null
}
