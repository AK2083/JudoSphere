/**
 * Pure wire-payload validation for report intake (Feature #136 / Task #150 / #174).
 * Edge Function mirrors these rules in `supabase/functions/report-intake/validate.ts`.
 * No database writes — reject paths must stay side-effect free.
 */

import {
  sanitizeLogTextForClient,
  sanitizeStructuredExtractForClient
} from '@shared/lib/logRedact/sanitizeLogTextForClient'

import { parseOptionalReportKind } from './gitHubIssueSeverity'
import type { JsonObject, JsonValue } from './jsonValue'
import {
  REPORT_WIRE_CONTRACT_VERSION_MIN,
  REPORT_WIRE_DESCRIPTION_MAX_CHARS,
  REPORT_WIRE_FINGERPRINT_HEX_LENGTH,
  REPORT_WIRE_KINDS,
  REPORT_WIRE_LOG_EXCERPT_MAX_CHARS,
  REPORT_WIRE_TITLE_MAX_CHARS,
  REPORT_WIRE_USER_NOTES_MAX_CHARS,
  type ReportWireBugPayload,
  type ReportWireErrorCode,
  type ReportWireFeatureRequestPayload,
  type ReportWireKind,
  type ReportWireOptionalNotesResult,
  type ReportWirePayload,
  type ReportWireRequiredField,
  type ReportWireValidationFailure,
  type ReportWireValidationResult
} from './reportWireTypes'

/** Field rule for one required identity wire key (table-driven validate). */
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
    field: 'app_version',
    error: 'invalid_app_version',
    parse: parseNonEmptyString
  }
]

function parseOptionalUserNotes(raw: JsonValue | undefined): ReportWireOptionalNotesResult {
  if (raw === undefined || raw === null) return { ok: true }
  if (typeof raw !== 'string') return fail('invalid_user_notes', 'user_notes')
  const trimmed = raw.trim()
  if (trimmed === '') return { ok: true }
  if (trimmed.length > REPORT_WIRE_USER_NOTES_MAX_CHARS) {
    return fail('invalid_user_notes', 'user_notes')
  }
  return { ok: true, value: trimmed }
}

function requireMaxChars(
  value: string,
  max: number,
  error: ReportWireErrorCode,
  field: string
): ReportWireValidationFailure | null {
  return value.length > max ? fail(error, field) : null
}

function scrubBugPayload(payload: ReportWireBugPayload): ReportWireBugPayload {
  const scrubbed: ReportWireBugPayload = {
    ...payload,
    log_excerpt: sanitizeStructuredExtractForClient(payload.log_excerpt)
  }
  if (payload.user_notes !== undefined) {
    scrubbed.user_notes = sanitizeLogTextForClient(payload.user_notes)
  }
  return scrubbed
}

function scrubFeaturePayload(
  payload: ReportWireFeatureRequestPayload
): ReportWireFeatureRequestPayload {
  const scrubbed: ReportWireFeatureRequestPayload = {
    ...payload,
    title: sanitizeLogTextForClient(payload.title),
    description: sanitizeLogTextForClient(payload.description)
  }
  if (payload.user_notes !== undefined) {
    scrubbed.user_notes = sanitizeLogTextForClient(payload.user_notes)
  }
  if (payload.log_excerpt !== undefined) {
    scrubbed.log_excerpt = sanitizeStructuredExtractForClient(payload.log_excerpt)
  }
  return scrubbed
}

function parseKind(raw: JsonValue | undefined): ReportWireKind | null | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return (REPORT_WIRE_KINDS as readonly string[]).includes(trimmed)
    ? (trimmed as ReportWireKind)
    : null
}

function parseOptionalFingerprint(
  raw: JsonValue | undefined
): { ok: true; value?: string } | ReportWireValidationFailure {
  if (raw === undefined || raw === null) return { ok: true }
  if (typeof raw !== 'string') return fail('invalid_fingerprint', 'fingerprint')
  const trimmed = raw.trim()
  if (trimmed === '') return { ok: true }
  if (!FINGERPRINT_RE.test(trimmed)) return fail('invalid_fingerprint', 'fingerprint')
  return { ok: true, value: trimmed.toLowerCase() }
}

function parseOptionalOccurrence(
  raw: JsonValue | undefined
): { ok: true; value?: number } | ReportWireValidationFailure {
  if (raw === undefined || raw === null) return { ok: true }
  const value = parseMinInt(raw, 1)
  if (value === undefined) return fail('invalid_occurrence', 'occurrence')
  return { ok: true, value }
}

function parseOptionalLogExcerpt(
  raw: JsonValue | undefined
): { ok: true; value?: string } | ReportWireValidationFailure {
  if (raw === undefined || raw === null) return { ok: true }
  if (typeof raw !== 'string') return fail('invalid_log_excerpt', 'log_excerpt')
  const oversize = requireMaxChars(
    raw,
    REPORT_WIRE_LOG_EXCERPT_MAX_CHARS,
    'invalid_log_excerpt',
    'log_excerpt'
  )
  if (oversize) return oversize
  return { ok: true, value: raw }
}

function parseRequiredFeatureText(
  raw: JsonValue | undefined,
  field: 'title' | 'description',
  error: ReportWireErrorCode
): { ok: true; value: string } | ReportWireValidationFailure {
  const value = parseNonEmptyString(raw)
  if (value === undefined) return fail(error, field)
  const max = field === 'title' ? REPORT_WIRE_TITLE_MAX_CHARS : REPORT_WIRE_DESCRIPTION_MAX_CHARS
  const oversize = requireMaxChars(value, max, error, field)
  if (oversize) return oversize
  return { ok: true, value }
}

function parseReportKindField(
  raw: JsonValue | undefined
): { ok: true; value?: ReportWireBugPayload['report_kind'] } | ReportWireValidationFailure {
  if (raw !== undefined && raw !== null && typeof raw !== 'string') {
    return fail('invalid_report_kind', 'report_kind')
  }
  const kind = parseOptionalReportKind(typeof raw === 'string' ? raw : undefined)
  if (kind === null) return fail('invalid_report_kind', 'report_kind')
  return kind === undefined ? { ok: true } : { ok: true, value: kind }
}

function validateBugPayload(
  body: JsonObject,
  base: Pick<ReportWireBugPayload, 'contract_version' | 'event_id' | 'app_version' | 'user_notes'>
): ReportWireValidationResult {
  const fingerprint = parseMatchingString(body.fingerprint, FINGERPRINT_RE, (value) =>
    value.toLowerCase()
  )
  if (fingerprint === undefined) return fail('invalid_fingerprint', 'fingerprint')

  const occurrence = parseMinInt(body.occurrence, 1)
  if (occurrence === undefined) return fail('invalid_occurrence', 'occurrence')

  if (typeof body.log_excerpt !== 'string') return fail('invalid_log_excerpt', 'log_excerpt')
  const excerptOversize = requireMaxChars(
    body.log_excerpt,
    REPORT_WIRE_LOG_EXCERPT_MAX_CHARS,
    'invalid_log_excerpt',
    'log_excerpt'
  )
  if (excerptOversize) return excerptOversize

  const reportKind = parseReportKindField(body.report_kind)
  if (!reportKind.ok) return reportKind

  const payload: ReportWireBugPayload = {
    kind: 'bug',
    contract_version: base.contract_version,
    event_id: base.event_id,
    fingerprint,
    occurrence,
    log_excerpt: body.log_excerpt,
    app_version: base.app_version
  }
  if (base.user_notes !== undefined) payload.user_notes = base.user_notes
  if (reportKind.value !== undefined) payload.report_kind = reportKind.value
  return { ok: true, payload: scrubBugPayload(payload) }
}

function validateFeatureRequestPayload(
  body: JsonObject,
  base: Pick<
    ReportWireFeatureRequestPayload,
    'contract_version' | 'event_id' | 'app_version' | 'user_notes'
  >
): ReportWireValidationResult {
  if (body.report_kind !== undefined && body.report_kind !== null) {
    return fail('invalid_report_kind', 'report_kind')
  }

  const title = parseRequiredFeatureText(body.title, 'title', 'invalid_title')
  if (!title.ok) return title
  const description = parseRequiredFeatureText(
    body.description,
    'description',
    'invalid_description'
  )
  if (!description.ok) return description

  const fingerprint = parseOptionalFingerprint(body.fingerprint)
  if (!fingerprint.ok) return fingerprint
  const occurrence = parseOptionalOccurrence(body.occurrence)
  if (!occurrence.ok) return occurrence
  const logExcerpt = parseOptionalLogExcerpt(body.log_excerpt)
  if (!logExcerpt.ok) return logExcerpt

  const payload: ReportWireFeatureRequestPayload = {
    kind: 'feature_request',
    contract_version: base.contract_version,
    event_id: base.event_id,
    app_version: base.app_version,
    title: title.value,
    description: description.value
  }
  if (base.user_notes !== undefined) payload.user_notes = base.user_notes
  if (fingerprint.value !== undefined) payload.fingerprint = fingerprint.value
  if (occurrence.value !== undefined) payload.occurrence = occurrence.value
  if (logExcerpt.value !== undefined) payload.log_excerpt = logExcerpt.value
  return { ok: true, payload: scrubFeaturePayload(payload) }
}

/**
 * Validates a parsed JSON body against the published upload contract.
 * Does not perform I/O or database writes.
 * Omitted `kind` defaults to `bug` (v1 payloads remain valid).
 *
 * @param body - Parsed JSON value (`request.json()` / `JSON.parse` cast to {@link JsonValue})
 * @returns Success with normalized payload, or a 4xx error code without side effects
 */
export function validateReportWireBody(body: JsonValue): ReportWireValidationResult {
  if (!isPlainObject(body)) {
    return fail('invalid_body')
  }

  const common = {} as Pick<
    ReportWirePayload,
    'contract_version' | 'event_id' | 'app_version' | 'user_notes'
  >
  for (const rule of REQUIRED_FIELD_RULES) {
    const value = rule.parse(body[rule.field])
    if (value === undefined) {
      return fail(rule.error, rule.field)
    }
    Object.assign(common, { [rule.field]: value })
  }

  const notes = parseOptionalUserNotes(body.user_notes)
  if (!notes.ok) return notes
  if (notes.value !== undefined) {
    common.user_notes = notes.value
  }

  const kind = parseKind(body.kind)
  if (kind === null) return fail('invalid_kind', 'kind')
  const resolvedKind: ReportWireKind = kind ?? 'bug'

  return resolvedKind === 'bug'
    ? validateBugPayload(body, common)
    : validateFeatureRequestPayload(body, common)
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
