/**
 * Upload-contract wire types and validate outcomes for report intake.
 */

/** Minimum accepted `contract_version` (schema + upload contract). */
export const REPORT_WIRE_CONTRACT_VERSION_MIN = 1

/** Current host-stamped contract version (kind + feature-request fields). */
export const REPORT_WIRE_CONTRACT_VERSION_CURRENT = 2

/** SHA-256 hex digest length produced by the host fingerprint helper. */
export const REPORT_WIRE_FINGERPRINT_HEX_LENGTH = 64

/** Max `user_notes` characters (matches UI `FEEDBACK_NOTES_MAX_LENGTH`). */
export const REPORT_WIRE_USER_NOTES_MAX_CHARS = 1000

/** Max feature `title` characters (matches UI `FEEDBACK_FEATURE_TEXT_MAX_LENGTH`). */
export const REPORT_WIRE_TITLE_MAX_CHARS = 500

/** Max feature `description` characters (matches UI `FEEDBACK_FEATURE_TEXT_MAX_LENGTH`). */
export const REPORT_WIRE_DESCRIPTION_MAX_CHARS = 500

/** Max `log_excerpt` characters (matches host `MAX_FEEDBACK_LOG_EXCERPT_BYTES` for ASCII). */
export const REPORT_WIRE_LOG_EXCERPT_MAX_CHARS = 512 * 1024

/** Stable intake kinds on the shared upload pipe (`bug` | `feature_request`). */
export const REPORT_WIRE_KINDS = ['bug', 'feature_request'] as const

/** One of {@link REPORT_WIRE_KINDS}. */
export type ReportWireKind = (typeof REPORT_WIRE_KINDS)[number]

/** Stable error codes returned by the Edge Function validate path. */
export const REPORT_WIRE_ERROR_CODES = [
  'method_not_allowed',
  'invalid_json',
  'invalid_body',
  'invalid_contract_version',
  'invalid_event_id',
  'invalid_fingerprint',
  'invalid_occurrence',
  'invalid_log_excerpt',
  'invalid_app_version',
  'invalid_user_notes',
  'invalid_report_kind',
  'invalid_kind',
  'invalid_title',
  'invalid_description'
] as const

/** One of {@link REPORT_WIRE_ERROR_CODES}. */
export type ReportWireErrorCode = (typeof REPORT_WIRE_ERROR_CODES)[number]

/** Optional intake classification for severity (crash | error | feedback). */
export type ReportWireReportKind = 'crash' | 'error' | 'feedback'

/** Shared identity fields on every validated wire payload. */
export type ReportWireCommonFields = {
  contract_version: number
  event_id: string
  app_version: string
  user_notes?: string
}

/** Validated crash/bug upload payload (`kind=bug`). */
export type ReportWireBugPayload = ReportWireCommonFields & {
  kind: 'bug'
  fingerprint: string
  occurrence: number
  log_excerpt: string
  /** Optional; when omitted the GitHub gate infers from `log_excerpt`. */
  report_kind?: ReportWireReportKind
}

/** Validated feature-request upload payload (`kind=feature_request`). */
export type ReportWireFeatureRequestPayload = ReportWireCommonFields & {
  kind: 'feature_request'
  title: string
  description: string
  fingerprint?: string
  occurrence?: number
  log_excerpt?: string
}

/** Normalized wire payload after successful validation. */
export type ReportWirePayload = ReportWireBugPayload | ReportWireFeatureRequestPayload

/**
 * Always-required identity fields shared by both kinds.
 * Kind-specific required fields are validated after `kind` is known.
 */
export type ReportWireRequiredField = 'contract_version' | 'event_id' | 'app_version'

/** Failed validation result (HTTP 4xx, no side effects). */
export type ReportWireValidationFailure = {
  ok: false
  error: ReportWireErrorCode
  field?: string
}

/** Successful validation result. */
export type ReportWireValidationSuccess = {
  ok: true
  payload: ReportWirePayload
}

/** Discriminated result of validating a parsed JSON body. */
export type ReportWireValidationResult = ReportWireValidationSuccess | ReportWireValidationFailure

/** Successful optional-notes parse (blank / omitted → no value). */
export type ReportWireOptionalNotesSuccess = {
  ok: true
  value?: string
}

/** Result of parsing optional `user_notes`. */
export type ReportWireOptionalNotesResult =
  ReportWireOptionalNotesSuccess | ReportWireValidationFailure

/**
 * Type guard for bug payloads (fingerprint fold / GitHub Bug gate).
 *
 * @param payload - Validated wire payload
 * @returns True when `kind` is `bug`
 */
export function isReportWireBugPayload(
  payload: ReportWirePayload
): payload is ReportWireBugPayload {
  return payload.kind === 'bug'
}

/**
 * Type guard for feature-request payloads.
 *
 * @param payload - Validated wire payload
 * @returns True when `kind` is `feature_request`
 */
export function isReportWireFeatureRequestPayload(
  payload: ReportWirePayload
): payload is ReportWireFeatureRequestPayload {
  return payload.kind === 'feature_request'
}
